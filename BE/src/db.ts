import mysql from "mysql2/promise";
import type { Pool, PoolConnection } from "mysql2/promise";

// 테이블이 없으면 만든다. 이미 있으면 건드리지 않는다.
// 시간은 모두 UTC로 저장하고, 화면에 보낼 때 한국 시간으로 바꾼다.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS reports (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    -- 신고한 브라우저 (fdm_client 쿠키). 예시 신고는 'sample'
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

// 처음 켰을 때(신고가 하나도 없을 때)와 "시연 데이터 처음으로"를 눌렀을 때 넣는 예시 신고
const SAMPLE_REPORTS = [
  {
    scope: "COMMON",
    title: "샤워실 3번 칸 온수 안 나옴",
    place: "4층 공용 샤워실",
    room: null,
    facility: "샤워실",
    content: "3번 칸에서 찬물만 나와요. 다른 칸은 괜찮아요.",
    status: "COMPLETED",
    same: 7,
    createdAt: "2026-10-28 00:00:00",
  },
  {
    scope: "COMMON",
    title: "2번 건조기 작동 안 됨",
    place: "3층 남자세탁실",
    room: null,
    facility: "건조기",
    content: "버튼을 눌러도 드럼이 돌아가지 않아요. 전원은 들어와요.",
    status: "REPAIRING",
    same: 5,
    createdAt: "2026-11-03 00:00:00",
  },
  {
    scope: "COMMON",
    title: "1번 자판기 동전 걸림",
    place: "1층 휴게실",
    room: null,
    facility: "자판기",
    content: "500원을 넣으면 걸려서 안 들어가요. 반환 레버도 안 돼요.",
    status: "REVIEWING",
    same: 3,
    createdAt: "2026-11-01 00:00:00",
  },
  {
    scope: "COMMON",
    title: "복도 끝 전등 깜빡임",
    place: "2층 복도",
    room: null,
    facility: "전등",
    content: "비상구 쪽 복도 끝 전등이 계속 깜빡여요.",
    status: "RECEIVED",
    same: 1,
    createdAt: "2026-11-05 00:00:00",
  },
  {
    scope: "ROOM",
    title: "호실 천장 전등 안 켜짐",
    place: null,
    room: "312",
    facility: "전등",
    content: "스위치를 눌러도 천장 전등이 켜지지 않아요. 스탠드는 켜져요.",
    status: "REVIEWING",
    same: 0,
    createdAt: "2026-11-04 00:00:00",
  },
];

let pool: Pool | null = null;

// 연결 묶음(pool). 요청마다 연결을 새로 만들지 않고 돌려 쓴다.
function db(): Pool {
  if (pool == null) throw new Error("initDb()를 먼저 불러야 합니다");
  return pool;
}

// 서버가 켜질 때 한 번: 연결 → 테이블 만들기 → 비어 있으면 예시 신고 넣기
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

  const [rows] = await pool.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM reports");
  if (Number(rows[0]?.n) == 0) {
    await insertSamples(pool);
  }
}

async function insertSamples(conn: Pool | PoolConnection) {
  for (const r of SAMPLE_REPORTS) {
    await conn.query(
      `INSERT INTO reports (reporter_id, scope, title, place, room_number, facility, content, status, same_count, created_at, updated_at)
       VALUES ('sample', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.scope, r.title, r.place, r.room, r.facility, r.content, r.status, r.same, r.createdAt, r.createdAt],
    );
  }
}

// 모든 신고를 지우고 예시 신고만 다시 넣는다. 신고 번호도 1번부터 다시 시작한다.
async function resetToSamples() {
  const conn = await db().getConnection();
  try {
    await conn.query("DELETE FROM same_marks");
    await conn.query("DELETE FROM report_photos");
    await conn.query("DELETE FROM reports");
    await conn.query("ALTER TABLE reports AUTO_INCREMENT = 1");
    await insertSamples(conn);
  } finally {
    conn.release();
  }
}

export { db, initDb, resetToSamples };
