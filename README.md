# FDM (Fix Dormitory)

기숙사 시설 고장 신고 서비스예요. 학생은 고장을 신고하고 처리 상황을 확인하고, 사감 선생님은 신고를 모아 보고 처리 상태를 바꿀 수 있어요.

## 배포 위치
https://fdm.kjh9211.kr

## 폴더 구조

```
service/
├── BE/                 # 서버 (Express + TypeScript)
│   ├── src/
│   │   ├── index.ts     # 서버 시작, FE 파일 제공, API 연결
│   │   ├── checkEnv.ts  # 필요한 환경변수 확인
│   │   ├── adminAuth.ts # 관리자 비밀번호 확인
│   │   ├── db.ts        # MySQL 연결, 테이블 만들기, 예시 신고
│   │   ├── reports.ts   # 신고 저장/조회
│   │   └── api/v1.ts    # /api/v1 API
│   └── .env.example    # 환경변수 예시
├── FE/                 # 화면 (HTML, CSS, JS)
│   ├── User/           # 학생용 화면
│   ├── Admin/          # 사감 선생님용 화면
│   ├── css/
│   └── js/
└── package.json        # 루트 실행 스크립트
```

서버 하나가 FE 화면과 API를 같은 포트로 함께 제공해요.

## 실행 방법

[Node.js](https://nodejs.org/)와 [MySQL](https://dev.mysql.com/downloads/mysql/)이 필요해요. (Node.js 22, MySQL 8.0에서 확인했어요)

1. MySQL에 데이터베이스와 계정을 만들어요. 테이블은 서버가 처음 켜질 때 알아서 만들어요.

   ```sql
   CREATE DATABASE fdm CHARACTER SET utf8mb4;
   CREATE USER 'fdm'@'localhost' IDENTIFIED BY '비밀번호';
   CREATE USER 'fdm'@'127.0.0.1' IDENTIFIED BY '비밀번호';
   GRANT ALL PRIVILEGES ON fdm.* TO 'fdm'@'localhost';
   GRANT ALL PRIVILEGES ON fdm.* TO 'fdm'@'127.0.0.1';
   ```

2. 환경변수 파일을 만들어요. **루트가 아니라 `BE` 폴더 안**에 만들어야 해요.

   ```bash
   cp BE/.env.example BE/.env
   ```

   Windows 명령 프롬프트에서는 `copy BE\.env.example BE\.env`를 쓰면 돼요. 만든 다음 `ADMIN_PASSWORD`와 `DB_PASSWORD`를 채워요.

3. 의존성을 설치해요. 처음 한 번만 하면 되고, BE 의존성까지 자동으로 설치돼요.

   ```bash
   npm install
   ```

4. 서버를 실행해요. BE를 빌드한 다음 서버를 켜요.

   ```bash
   npm start
   ```

5. 브라우저에서 <http://localhost:3000>에 접속해요.

`BE/.env`가 없거나 필수 환경변수가 비어 있으면 `필요한 환경변수가 없습니다: (이름)` 에러가 나면서 서버가 켜지지 않아요. MySQL에 연결하지 못해도 서버가 켜지지 않아요.

### npm 스크립트 (루트에서 실행)

| 명령 | 하는 일 |
| --- | --- |
| `npm install` | 루트와 `BE` 의존성 설치 |
| `npm run build` | `BE`를 TypeScript에서 JavaScript로 빌드 (`BE/dist`) |
| `npm start` | `BE` 빌드 후 서버 실행 |

### 환경변수 (`BE/.env`)

| 이름 | 설명 | 예시 |
| --- | --- | --- |
| `PORT` | 서버 포트 (필수) | `3000` |
| `ADMIN_PASSWORD` | 관리자 페이지(`/Admin`)와 관리자 API(`/api/v1/admin`) 비밀번호 (필수) | |
| `DB_HOST` | MySQL 주소 (필수) | `127.0.0.1` |
| `DB_PORT` | MySQL 포트 | `3306` |
| `DB_USER` | MySQL 계정 (필수) | `fdm` |
| `DB_PASSWORD` | MySQL 비밀번호 (필수) | |
| `DB_NAME` | 데이터베이스 이름 (필수) | `fdm` |

## 주소

| 주소 | 화면 |
| --- | --- |
| `/` | `/User/`로 이동 |
| `/User/` | 신고 현황 |
| `/User/report.html` | 고장 신고 |
| `/User/my-report.html` | 내 신고 |
| `/User/detail.html?id=번호` | 신고 상세 |
| `/Admin/` | 신고 관리 (사감 선생님용) |
| `/api/v1` | API |

## 화면

### 학생용 (`FE/User`)

- **신고 현황**: 공용시설 신고 목록을 봐요.
- **고장 신고**: 공용시설과 개인 호실 중에서 골라서 신고해요. 제목, 장소(개인 호실은 호실 번호), 시설, 고장 내용, 사진(선택)을 적어요.
- **내 신고**: 내가 올린 공용시설 신고와 개인 호실 신고를 봐요.
- **신고 상세**: 처리 단계를 확인해요. 공용시설 신고는 같은 고장일 때 "나도 같은 문제예요"를 누를 수 있어요.

개인 호실 신고는 다른 학생에게 보이지 않아요. 나는 "내 신고"에서, 사감 선생님은 "신고 관리"에서 볼 수 있어요.

### 사감 선생님용 (`FE/Admin`)

- **신고 관리**: 전체, 공용시설, 개인 호실로 나눠 보고 정렬할 수 있어요. 정렬 기준은 같은 문제 많은 순, 처리 급한 순, 최신순, 오래된 순이에요.
- 처리 상태는 `접수됨 → 확인 중 → 수리 중 → 완료` 순서로 바꿔요.

## 데이터 저장

신고 데이터는 서버의 **MySQL**에 저장해요. 모든 브라우저와 PC가 같은 데이터를 봐요.

| 테이블 | 내용 |
| --- | --- |
| `reports` | 신고 (종류, 제목, 장소/호실, 시설, 내용, 처리 상태, 같은 문제 수) |
| `report_photos` | 신고 사진 (신고 하나에 1장, 10MB까지) |
| `same_marks` | "나도 같은 문제예요"를 누른 기록 (한 브라우저는 신고 하나에 한 번만) |

- 아직 학생 로그인이 없어서, 누가 올린 신고인지는 **브라우저 쿠키(`fdm_client`)** 로 구분해요. 쿠키를 지우거나 다른 브라우저로 들어오면 "내 신고"가 비어 보여요.
- 개인 호실 신고는 올린 브라우저와 관리자만 볼 수 있어요. (사진도 마찬가지)
- 처음 켰을 때 신고가 하나도 없으면 예시 신고를 넣어요. 예시 신고는 누구의 "내 신고"도 아니에요.
- 각 화면 아래쪽의 "시연 데이터 처음으로" 버튼을 누르면 **서버의 모든 신고가 지워지고** 예시 신고만 남아요. 관리자 비밀번호가 있어야 해요.

### API (`/api/v1`)

| 요청 | 하는 일 |
| --- | --- |
| `GET /reports` | 학생이 볼 수 있는 신고 목록 (공용시설 전부 + 내 개인 호실) |
| `POST /reports` | 신고하기 (`type`, `title`, `place` 또는 `room`, `facility`, `content`, `photo`(선택, data URL)) |
| `GET /reports/:id` | 신고 하나 (다른 사람 개인 호실 신고는 403) |
| `GET /reports/:id/photo` | 신고 사진 |
| `POST /reports/:id/same` | 나도 같은 문제예요 |
| `GET /admin/reports` | 관리자: 전체 신고 목록 |
| `GET /admin/reports/:id/photo` | 관리자: 신고 사진 |
| `PATCH /admin/reports/:id/status` | 관리자: 처리 상태 바꾸기 (`{"status": "확인 중"}`) |
| `POST /admin/demo/reset` | 관리자: 시연 데이터 처음으로 |

`/admin`으로 시작하는 요청은 관리자 비밀번호(HTTP Basic)가 필요해요. 에러는 `{"message": "..."}` 모양으로 와요.

## 라이선스

[MIT](LICENSE)
