// 신고 데이터를 서버에서 불러오고 저장하는 파일
// 신고는 서버의 MySQL에 저장된다. 여기 있는 함수들은 서버 API(/api/v1)를 부른다.
// 누가 올린 신고인지는 서버가 브라우저 쿠키로 구분한다. (아직 로그인이 없어서)

// 서버에 요청을 보내고 결과(JSON)를 돌려준다. 실패하면 에러 메시지를 담은 Error를 던진다.
async function callApi(method, path, body) {
    const options = { method: method, headers: {} };
    if (body !== undefined) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch("/api/v1" + path, options);
    } catch (error) {
        throw new Error("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
    }

    let data = null;
    try {
        data = await response.json();
    } catch (error) {
        data = null;
    }

    if (!response.ok) {
        let message = "요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
        if (data != null && data.message) {
            message = data.message;
        } else if (response.status == 401) {
            message = "관리자 비밀번호가 필요해요.";
        }
        const error = new Error(message);
        error.status = response.status;
        throw error;
    }
    return data;
}

// 학생이 볼 수 있는 신고 목록 (공용시설 신고 전부 + 내 개인 호실 신고)
function getReports() {
    return callApi("GET", "/reports");
}

// 신고 하나 (없으면 404, 다른 사람 개인 호실 신고면 403 에러)
function getReport(id) {
    return callApi("GET", "/reports/" + id);
}

// 새 신고 올리기. 저장된 신고를 돌려준다.
function createReport(report) {
    return callApi("POST", "/reports", report);
}

// "나도 같은 문제예요" 누르기. 바뀐 신고를 돌려준다.
function pressSame(id) {
    return callApi("POST", "/reports/" + id + "/same");
}

// 사감 선생님 화면: 전체 신고 목록
function getAdminReports() {
    return callApi("GET", "/admin/reports");
}

// 사감 선생님 화면: 처리 상태 바꾸기 ("접수됨", "확인 중", "수리 중", "완료")
function updateStatus(id, status) {
    return callApi("PATCH", "/admin/reports/" + id + "/status", { status: status });
}

// 신고 사진 주소
function photoUrl(id) {
    return "/api/v1/reports/" + id + "/photo";
}

// id로 신고 하나 찾기
function findReport(reports, id) {
    for (let i = 0; i < reports.length; i++) {
        if (reports[i].id == id) {
            return reports[i];
        }
    }
    return null;
}

// 상태 이름 -> CSS 클래스에 쓸 영어 이름
function statusClass(status) {
    if (status == "접수됨") {
        return "received";
    } else if (status == "확인 중") {
        return "checking";
    } else if (status == "수리 중") {
        return "repairing";
    } else {
        return "done";
    }
}

// 상태 이름 -> 몇 번째 단계인지
function statusStep(status) {
    if (status == "접수됨") {
        return 1;
    } else if (status == "확인 중") {
        return 2;
    } else if (status == "수리 중") {
        return 3;
    } else {
        return 4;
    }
}

// 상태 이름 -> 색깔
function statusColor(status) {
    if (status == "접수됨") {
        return "#6b7180";
    } else if (status == "확인 중") {
        return "#7b5fd6";
    } else if (status == "수리 중") {
        return "#d0752e";
    } else {
        return "#3a9a5c";
    }
}

// 상태마다 보여 줄 설명
function statusNote(status) {
    if (status == "접수됨") {
        return "신고가 접수됐어요. 사감 선생님이 확인하면 '확인 중'으로 바뀌어요.";
    } else if (status == "확인 중") {
        return "사감 선생님이 신고 내용을 확인했어요. 수리 요청이 들어가면 '수리 중'으로 바뀌어요.";
    } else if (status == "수리 중") {
        return "수리 요청이 들어가 처리 중이에요. 완료되면 이 화면과 내 신고에 바로 표시돼요.";
    } else {
        return "수리가 끝났어요. 아직 고장이면 새로 신고해 주세요.";
    }
}

// 점 + 상태 글자 HTML
function statusHtml(status) {
    return '<span class="status"><span class="dot dot-' + statusClass(status) + '"></span>' + status + '</span>';
}

// 사용자가 쓴 글에 < 나 > 가 있으면 HTML 태그로 읽혀서 화면이 깨진다.
// 그래서 한 글자씩 보면서 바꿔 준다.
function safeText(text) {
    let result = "";
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch == "<") {
            result = result + "&lt;";
        } else if (ch == ">") {
            result = result + "&gt;";
        } else if (ch == "&") {
            result = result + "&amp;";
        } else if (ch == '"') {
            result = result + "&quot;";
        } else {
            result = result + ch;
        }
    }
    return result;
}

// 신고 위치 글자 (공용시설은 장소, 개인 호실은 호실 번호)
function placeText(report) {
    if (report.type == "room") {
        return report.room + "호";
    } else {
        return report.place;
    }
}

// 숫자 통통 튀는 효과
function popEffect(element) {
    element.classList.remove("pop");
    // 이 줄이 있어야 애니메이션이 다시 시작된다고 함
    void element.offsetWidth;
    element.classList.add("pop");
}

// 모든 페이지 아래에 있는 "시연 데이터 처음으로" 버튼
// 서버에 저장된 모든 사람의 신고가 지워지고 예시 신고만 남는다. 관리자 비밀번호가 있어야 한다.
document.addEventListener("DOMContentLoaded", function () {
    const resetButton = document.getElementById("resetButton");

    if (resetButton) {
        resetButton.addEventListener("click", async function () {
            const ok = confirm("모든 신고 데이터를 처음 상태로 되돌릴까요?\n서버에 저장된 신고가 모두 지워지고 예시 신고만 남아요.");
            if (ok) {
                try {
                    await callApi("POST", "/admin/demo/reset");
                    location.reload();
                } catch (error) {
                    alert(error.message);
                }
            }
        });
    }
});
