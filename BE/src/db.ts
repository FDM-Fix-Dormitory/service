import mysql from "mysql2/promise";
import type { Pool } from "mysql2/promise";

// 테이블이 없으면 만든다. 이미 있으면 건드리지 않는다.
// 시간은 모두 UTC로 저장하고, 화면에 보낼 때 한국 시간으로 바꾼다.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS reports (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    -- 신고한 브라우저 (fdm_client 쿠키).
    reporter_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    scope ENUM('COMMON','ROOM') NOT NULL,
    title VARCHAR(100) NOT NULL,
    place VARCHAR(100) NULL,
    room_number VARCHAR(4) CHARACTER SET ascii NULL,
    facility VARCHAR(30) NOT NULL,
    content TEXT NOT NULL,
    status ENUM('RECEIVED','REVIEWING','REPAIRING','COMPLETED') NOT NULL DEFAULT 'RECEIVED',
    same_count INT UNSIGNED NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    updated_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT reports_place_by_scope CHECK (
      (scope = 'COMMON' AND place IS NOT NULL AND room_number IS NULL) OR
      (scope = 'ROOM' AND place IS NULL AND room_number IS NOT NULL)
    ),
    INDEX reports_scope (scope, id),
    INDEX reports_reporter (reporter_id, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS report_photos (
    report_id INT UNSIGNED NOT NULL PRIMARY KEY,
    content_type VARCHAR(50) CHARACTER SET ascii NOT NULL,
    data MEDIUMBLOB NOT NULL,
    byte_size INT UNSIGNED NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    CONSTRAINT report_photos_report FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  // "나도 같은 문제예요"를 누른 기록. 한 브라우저는 신고 하나에 한 번만 누를 수 있다.
  `CREATE TABLE IF NOT EXISTS same_marks (
    report_id INT UNSIGNED NOT NULL,
    client_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    PRIMARY KEY (report_id, client_id),
    CONSTRAINT same_marks_report FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

let pool: Pool | null = null;

// 연결 묶음(pool). 요청마다 연결을 새로 만들지 않고 돌려 쓴다.
function db(): Pool {
  if (pool == null) throw new Error("initDb()를 먼저 불러야 합니다");
  return pool;
}

// 서버가 켜질 때 한 번: 연결 → 테이블 만들기
async function initDb(env: NodeJS.ProcessEnv) {
  pool = mysql.createPool({
    host: env.DB_HOST!,
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER!,
    password: env.DB_PASSWORD!,
    database: env.DB_NAME!,
    connectionLimit: 5,
    charset: "utf8mb4",
    timezone: "Z",
  });

  for (const sql of SCHEMA) {
    await pool.query(sql);
  }
}

export { db, initDb };
