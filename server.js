// ═══════════════════════════════════════════════════════════════
//  QuizForge · server.js
//  Node.js + Express + MySQL2 Backend
//  CO1: Use database queries and web technologies (K3 Level)
// ═══════════════════════════════════════════════════════════════

require('dotenv').config();
const express    = require('express');
const mysql      = require('mysql2/promise');
const cors       = require('cors');
const bodyParser = require('body-parser');
const path       = require('path');
const crypto     = require('crypto');

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ────────────────────────────────────────────────
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public'))); // serve index.html

// ─── MySQL Connection Pool ─────────────────────────────────────
const pool = mysql.createPool({
  host:            process.env.DB_HOST     || 'localhost',
  user:            process.env.DB_USER     || 'root',
  password:        process.env.DB_PASSWORD || 'system',
  database:        process.env.DB_NAME     || 'quizforge_db',
  port:            process.env.DB_PORT     || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit:      0,
  charset:         'utf8mb4'
});

// Test connection on startup
(async () => {
  try {
    const conn = await pool.getConnection();
    console.log('✅  MySQL connected successfully');
    conn.release();
  } catch (err) {
    console.error('❌  MySQL connection failed:', err.message);
    console.log('💡  Make sure MySQL is running and .env is configured');
  }
})();

// ═══════════════════════════════════════════════════════════════
//  DATABASE INITIALISATION  (node server.js --init-db)
// ═══════════════════════════════════════════════════════════════
async function initDB() {
  const conn = await pool.getConnection();
  try {
    console.log('🔧  Creating tables…');

    await conn.query(`CREATE TABLE IF NOT EXISTS users (
      user_id    INT AUTO_INCREMENT PRIMARY KEY,
      full_name  VARCHAR(150) NOT NULL,
      email      VARCHAR(255) NOT NULL UNIQUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conn.query(`CREATE TABLE IF NOT EXISTS quizzes (
      quiz_id     INT AUTO_INCREMENT PRIMARY KEY,
      title       VARCHAR(200) NOT NULL,
      description TEXT,
      topic       VARCHAR(100) NOT NULL,
      icon        VARCHAR(10),
      time_limit  INT          DEFAULT 30,
      pass_score  DECIMAL(5,2) DEFAULT 60.00,
      is_active   TINYINT(1)   DEFAULT 1,
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conn.query(`CREATE TABLE IF NOT EXISTS questions (
      q_id        INT AUTO_INCREMENT PRIMARY KEY,
      quiz_id     INT NOT NULL,
      q_text      TEXT NOT NULL,
      option_a    VARCHAR(500) NOT NULL,
      option_b    VARCHAR(500) NOT NULL,
      option_c    VARCHAR(500) NOT NULL,
      option_d    VARCHAR(500) NOT NULL,
      correct_opt ENUM('A','B','C','D') NOT NULL,
      explanation TEXT,
      difficulty  ENUM('easy','medium','hard') DEFAULT 'medium',
      points      INT DEFAULT 10,
      FOREIGN KEY (quiz_id) REFERENCES quizzes(quiz_id) ON DELETE CASCADE,
      INDEX idx_quiz_diff (quiz_id, difficulty)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conn.query(`CREATE TABLE IF NOT EXISTS quiz_attempts (
      attempt_id   INT AUTO_INCREMENT PRIMARY KEY,
      user_id      INT NOT NULL,
      quiz_id      INT NOT NULL,
      score        DECIMAL(5,2),
      total_q      INT,
      correct_q    INT,
      time_taken   INT COMMENT 'seconds',
      passed       TINYINT(1) DEFAULT 0,
      started_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      completed_at TIMESTAMP NULL,
      FOREIGN KEY (user_id) REFERENCES users(user_id),
      FOREIGN KEY (quiz_id) REFERENCES quizzes(quiz_id),
      INDEX idx_user_quiz (user_id, quiz_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conn.query(`CREATE TABLE IF NOT EXISTS attempt_answers (
      answer_id  INT AUTO_INCREMENT PRIMARY KEY,
      attempt_id INT NOT NULL,
      q_id       INT NOT NULL,
      selected   ENUM('A','B','C','D'),
      is_correct TINYINT(1),
      time_taken INT,
      FOREIGN KEY (attempt_id) REFERENCES quiz_attempts(attempt_id) ON DELETE CASCADE,
      FOREIGN KEY (q_id)       REFERENCES questions(q_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    await conn.query(`CREATE TABLE IF NOT EXISTS certificates (
      cert_id    INT AUTO_INCREMENT PRIMARY KEY,
      attempt_id INT NOT NULL UNIQUE,
      cert_code  VARCHAR(50) NOT NULL UNIQUE,
      issued_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (attempt_id) REFERENCES quiz_attempts(attempt_id),
      INDEX idx_cert_code (cert_code)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

    console.log('✅  All 6 tables created');
  } finally {
    conn.release();
  }
}

// ═══════════════════════════════════════════════════════════════
//  SEED DATA  (node server.js --seed-db)
// ═══════════════════════════════════════════════════════════════
async function seedDB() {
  const conn = await pool.getConnection();
  try {
    console.log('🌱  Seeding data…');

    // Clear existing
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query('TRUNCATE TABLE questions');
    await conn.query('TRUNCATE TABLE quizzes');
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');

    // Insert quizzes
    await conn.query(`INSERT INTO quizzes (title, topic, icon, time_limit, pass_score) VALUES
      ('HTML5 Fundamentals', 'Web Dev',    '🌐', 30, 60.00),
      ('JavaScript ES6+',    'Programming','⚡', 30, 65.00),
      ('MySQL Queries',      'Database',   '🗄️', 30, 70.00),
      ('CSS3 & Design',      'Web Dev',    '🎨', 30, 60.00)`);

    // Insert questions (all 24)
    const questions = [
      // HTML5 (quiz_id=1)
      [1,'What does HTML stand for?','HyperText Markup Language','HighText Machine Language','Hyperlink and Text Markup Language','HyperText Multiple Language','A','HTML stands for HyperText Markup Language.','easy'],
      [1,'Which HTML5 tag defines a navigation menu?','<menu>','<navigation>','<nav>','<navbar>','C','The <nav> element defines navigation links.','easy'],
      [1,'Correct HTML5 doctype declaration?','<!DOCTYPE HTML5>','<!DOCTYPE html>','<DOCTYPE html>','<!HTML>','B','The correct HTML5 doctype is <!DOCTYPE html>.','easy'],
      [1,'Which attribute makes an HTML5 input required?','mandatory','required','validate','must','B','The required attribute prevents submission when empty.','easy'],
      [1,'What does <canvas> do in HTML5?','Embeds video','Provides graphics via JavaScript','Creates a table','Formats text','B','Canvas draws graphics on the fly via JavaScript.','medium'],
      [1,'Which HTML5 API stores data with no expiry?','sessionStorage','IndexedDB','localStorage','cookies','C','localStorage persists data with no expiry date.','medium'],
      // JavaScript (quiz_id=2)
      [2,'What is a JavaScript closure?','A loop construct','A function retaining outer scope access','An object method','A type of error','B','A closure retains access to outer variables even after the outer function returns.','hard'],
      [2,'What does the "=>" syntax represent in ES6?','Arrow function','Comparison operator','Assignment operator','Bitwise operator','A','Arrow functions provide shorter syntax and no own "this".','easy'],
      [2,'What is the output of: typeof null','"object"','"null"','"undefined"','"boolean"','A','typeof null returns "object" — a well-known JS quirk.','medium'],
      [2,'Which method returns a filtered array?','map()','reduce()','filter()','forEach()','C','filter() creates a new array with elements passing the test.','easy'],
      [2,'What is Promise chaining used for?','Parallel loops','Sequential async operations','Creating objects','Event delegation','B','Promise chaining handles sequential async operations cleanly.','medium'],
      [2,'What does destructuring assignment do?','Destroys variables','Unpacks values from arrays/objects','Compresses code','Serializes data','B','Destructuring unpacks values from arrays or objects.','medium'],
      // MySQL (quiz_id=3)
      [3,'Which clause filters groups in SQL?','WHERE','GROUP BY','HAVING','ORDER BY','C','HAVING filters groups; WHERE filters individual rows.','medium'],
      [3,'What does JOIN do in SQL?','Creates a new table','Combines rows from tables','Deletes duplicates','Sorts results','B','JOIN combines rows based on a related column.','easy'],
      [3,'What is an INDEX used for in MySQL?','Data encryption','Faster query performance','Table backup','User auth','B','Indexes speed up SELECT queries.','medium'],
      [3,'Which constraint prevents NULL values?','UNIQUE','PRIMARY KEY','NOT NULL','DEFAULT','C','NOT NULL ensures a column cannot store NULL values.','easy'],
      [3,'What does EXPLAIN do in MySQL?','Shows create syntax','Displays query execution plan','Lists databases','Shows server status','B','EXPLAIN shows how MySQL executes a query.','hard'],
      [3,'What is a foreign key?','A key from another DB','A column referencing another table PK','An encrypted key','A unique identifier','B','A FOREIGN KEY references the PRIMARY KEY of another table.','medium'],
      // CSS3 (quiz_id=4)
      [4,'What does justify-content: space-between do?','Centers items','Places items at start','Distributes items with equal space between','Aligns vertically','C','space-between distributes flex items with equal space between them.','easy'],
      [4,'Which CSS property creates transitions?','animation','transition','transform','filter','B','The transition property specifies speed of property value changes.','easy'],
      [4,'What is the CSS Box Model?','margin, border, padding, content','width, height, color, font','display, position, float, clear','none of the above','A','The box model wraps every element: content, padding, border, margin.','easy'],
      [4,'What does position: sticky do?','Fixes to viewport','Removes from flow','Toggles between relative and fixed','Centers element','C','Sticky toggles between relative and fixed based on scroll position.','medium'],
      [4,'Which unit is relative to root font-size?','em','vh','rem','px','C','rem (root em) is relative to the <html> element font-size.','medium'],
      [4,'What is a CSS Custom Property?','A browser hack','A reusable value with -- prefix','A JS object','A media query','B','CSS variables are defined with -- prefix and used with var().','medium'],
    ];

    for (const q of questions) {
      await conn.query(
        `INSERT INTO questions (quiz_id,q_text,option_a,option_b,option_c,option_d,correct_opt,explanation,difficulty)
         VALUES (?,?,?,?,?,?,?,?,?)`, q
      );
    }
    console.log(`✅  Seeded 4 quizzes + ${questions.length} questions`);
  } finally {
    conn.release();
  }
}

// ═══════════════════════════════════════════════════════════════
//  ROUTES
// ═══════════════════════════════════════════════════════════════

// ── GET /  → serve index.html ──────────────────────────────────
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── GET /api/quizzes  → list all active quizzes ────────────────
app.get('/api/quizzes', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        q.quiz_id, q.title, q.topic, q.icon,
        q.time_limit, q.pass_score,
        (SELECT COUNT(*) FROM questions WHERE quiz_id = q.quiz_id) AS question_count,
        CASE
          WHEN AVG_DIFF.avg_diff <= 1.3 THEN 'easy'
          WHEN AVG_DIFF.avg_diff <= 1.7 THEN 'medium'
          ELSE 'hard'
        END AS difficulty
      FROM quizzes q
      LEFT JOIN (
        SELECT quiz_id,
               AVG(CASE difficulty WHEN 'easy' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END) AS avg_diff
        FROM questions GROUP BY quiz_id
      ) AVG_DIFF ON AVG_DIFF.quiz_id = q.quiz_id
      WHERE q.is_active = 1
      ORDER BY q.quiz_id
    `);
    res.json({ status: 'ok', quizzes: rows });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── GET /api/questions?quiz_id=1&difficulty=all&limit=6 ────────
app.get('/api/questions', async (req, res) => {
  const quiz_id    = parseInt(req.query.quiz_id) || 0;
  const difficulty = req.query.difficulty || 'all';
  const limit      = Math.min(parseInt(req.query.limit) || 6, 20);

  if (!quiz_id) return res.status(400).json({ status: 'error', message: 'quiz_id required' });

  try {
    const diffFilter = difficulty === 'all' ? '' : 'AND difficulty = ?';
    const params     = difficulty === 'all' ? [quiz_id, limit] : [quiz_id, difficulty, limit];

    const [rows] = await pool.query(`
      SELECT q_id, q_text,
             option_a, option_b, option_c, option_d,
             explanation, difficulty, points
      FROM questions
      WHERE quiz_id = ? ${diffFilter}
      ORDER BY RAND()
      LIMIT ?
    `, params);

    // NOTE: correct_opt is NOT sent to the client on load (security)
    res.json({ status: 'ok', quiz_id, questions: rows });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── GET /api/answer?q_id=5&selected=B ─────────────────────────
// Validates a single answer server-side
app.get('/api/answer', async (req, res) => {
  const q_id    = parseInt(req.query.q_id);
  const selected = (req.query.selected || '').toUpperCase();

  if (!q_id || !['A','B','C','D'].includes(selected))
    return res.status(400).json({ status: 'error', message: 'Invalid params' });

  try {
    const [[row]] = await pool.query(
      'SELECT correct_opt, explanation FROM questions WHERE q_id = ?', [q_id]
    );
    if (!row) return res.status(404).json({ status: 'error', message: 'Question not found' });

    res.json({
      status:      'ok',
      correct_opt: row.correct_opt,
      is_correct:  selected === row.correct_opt,
      explanation: row.explanation
    });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── POST /api/attempt  → register user + save result ──────────
app.post('/api/attempt', async (req, res) => {
  const { full_name, email, quiz_id, total_q, correct_q, time_taken, answers } = req.body;

  if (!full_name || !email || !quiz_id)
    return res.status(400).json({ status: 'error', message: 'Missing required fields' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Upsert user
    await conn.query(`
      INSERT INTO users (full_name, email) VALUES (?, ?)
      ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)
    `, [full_name, email]);

    const [[userRow]] = await conn.query(
      'SELECT user_id FROM users WHERE email = ?', [email]
    );
    const user_id = userRow.user_id;

    // 2. Fetch quiz pass score
    const [[quiz]] = await conn.query(
      'SELECT pass_score FROM quizzes WHERE quiz_id = ?', [quiz_id]
    );
    const score  = parseFloat(((correct_q / total_q) * 100).toFixed(2));
    const passed = score >= parseFloat(quiz.pass_score) ? 1 : 0;

    // 3. Insert attempt
    const [attemptResult] = await conn.query(`
      INSERT INTO quiz_attempts
        (user_id, quiz_id, score, total_q, correct_q, time_taken, passed, completed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
    `, [user_id, quiz_id, score, total_q, correct_q, time_taken, passed]);
    const attempt_id = attemptResult.insertId;

    // 4. Insert individual answers
    if (Array.isArray(answers) && answers.length) {
      for (const ans of answers) {
        await conn.query(`
          INSERT INTO attempt_answers (attempt_id, q_id, selected, is_correct, time_taken)
          VALUES (?, ?, ?, ?, ?)
        `, [attempt_id, ans.q_id, ans.selected || null, ans.is_correct ? 1 : 0, ans.time_taken || 0]);
      }
    }

    // 5. Issue certificate if passed
    let cert_code = null;
    if (passed) {
      cert_code = 'QF-'
        + crypto.randomBytes(4).toString('hex').toUpperCase()
        + '-' + new Date().getFullYear();
      await conn.query(
        'INSERT INTO certificates (attempt_id, cert_code) VALUES (?, ?)',
        [attempt_id, cert_code]
      );
    }

    await conn.commit();

    res.json({
      status:      'ok',
      user_id,
      attempt_id,
      score,
      passed:      Boolean(passed),
      cert_code
    });

  } catch (err) {
    await conn.rollback();
    res.status(500).json({ status: 'error', message: err.message });
  } finally {
    conn.release();
  }
});

// ── GET /api/certificate?code=QF-XXXX ─────────────────────────
app.get('/api/certificate', async (req, res) => {
  const cert_code = req.query.code;
  if (!cert_code) return res.status(400).json({ status: 'error', message: 'code required' });

  try {
    const [[row]] = await pool.query(`
      SELECT
        c.cert_code, c.issued_at,
        u.full_name, u.email,
        qz.title AS quiz_title, qz.topic,
        qa.score, qa.correct_q, qa.total_q, qa.time_taken
      FROM certificates c
      JOIN quiz_attempts qa ON qa.attempt_id = c.attempt_id
      JOIN users         u  ON u.user_id     = qa.user_id
      JOIN quizzes       qz ON qz.quiz_id    = qa.quiz_id
      WHERE c.cert_code = ?
    `, [cert_code]);

    if (!row) return res.status(404).json({ status: 'error', message: 'Certificate not found' });
    res.json({ status: 'ok', certificate: row });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── GET /api/leaderboard?quiz_id=1 ────────────────────────────
app.get('/api/leaderboard', async (req, res) => {
  const quiz_id = parseInt(req.query.quiz_id) || null;
  try {
    const filter = quiz_id ? 'AND qa.quiz_id = ?' : '';
    const params = quiz_id ? [quiz_id] : [];

    const [rows] = await pool.query(`
      SELECT
        u.full_name, qz.title, qz.icon,
        qa.score, qa.correct_q, qa.total_q,
        qa.time_taken, qa.completed_at,
        RANK() OVER (PARTITION BY qa.quiz_id ORDER BY qa.score DESC, qa.time_taken ASC) AS rank_pos
      FROM quiz_attempts qa
      JOIN users   u  ON u.user_id  = qa.user_id
      JOIN quizzes qz ON qz.quiz_id = qa.quiz_id
      WHERE qa.passed = 1 ${filter}
      ORDER BY qz.quiz_id, rank_pos
      LIMIT 20
    `, params);
    res.json({ status: 'ok', leaderboard: rows });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── GET /api/stats ─────────────────────────────────────────────
app.get('/api/stats', async (req, res) => {
  try {
    const [[totals]] = await pool.query(`
      SELECT
        (SELECT COUNT(*) FROM users)         AS total_users,
        (SELECT COUNT(*) FROM quiz_attempts) AS total_attempts,
        (SELECT COUNT(*) FROM certificates)  AS total_certs,
        (SELECT ROUND(AVG(score),1) FROM quiz_attempts WHERE passed=1) AS avg_pass_score
    `);
    const [byTopic] = await pool.query(`
      SELECT qz.topic, qz.title, qz.icon,
             COUNT(*) AS attempts,
             ROUND(AVG(qa.score), 1) AS avg_score,
             SUM(qa.passed) AS passed_count
      FROM quiz_attempts qa
      JOIN quizzes qz ON qz.quiz_id = qa.quiz_id
      GROUP BY qz.quiz_id ORDER BY avg_score DESC
    `);
    res.json({ status: 'ok', totals, by_topic: byTopic });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
});

// ── 404 handler ────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ status: 'error', message: `Route ${req.path} not found` });
});

// ═══════════════════════════════════════════════════════════════
//  START SERVER  or  RUN DB TASKS
// ═══════════════════════════════════════════════════════════════
const args = process.argv.slice(2);

if (args.includes('--init-db')) {
  initDB().then(() => { console.log('Done.'); process.exit(0); }).catch(console.error);
} else if (args.includes('--seed-db')) {
  initDB().then(() => seedDB()).then(() => { console.log('Done.'); process.exit(0); }).catch(console.error);
} else {
  app.listen(PORT, () => {
    console.log('');
    console.log('╔══════════════════════════════════════════╗');
    console.log(`║   🎓 QuizForge Server running             ║`);
    console.log(`║   🌐 http://localhost:${PORT}               ║`);
    console.log('║   📡 MySQL → quizforge_db                ║');
    console.log('╚══════════════════════════════════════════╝');
    console.log('');
    console.log('  API Endpoints:');
    console.log('  GET  /api/quizzes');
    console.log('  GET  /api/questions?quiz_id=1&difficulty=all');
    console.log('  GET  /api/answer?q_id=1&selected=A');
    console.log('  POST /api/attempt');
    console.log('  GET  /api/certificate?code=QF-XXXX-2024');
    console.log('  GET  /api/leaderboard');
    console.log('  GET  /api/stats');
    console.log('');
  });
}
