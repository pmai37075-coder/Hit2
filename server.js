const express = require('express');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 8001;

// ====================== CẤU HÌNH ======================
const POLL_INTERVAL = 5000; // 5 giây
const RETRY_DELAY = 5000;
const MAX_HISTORY = 100;

// ====================== STORE ======================
let latest_result_101 = {
    Phien: 0,
    Xuc_xac_1: 0,
    Xuc_xac_2: 0,
    Xuc_xac_3: 0,
    Tong: 0,
    Ket_qua: "Chưa có",
    TX_Pattern: "",
    Du_doan: "Chưa có",
    id: "anhbantool1"
};

let history_101 = [];
let last_sid_101 = null;

// ====================== HÀM HỖ TRỢ ======================
function getTaiXiu(d1, d2, d3) {
    const total = d1 + d2 + d3;
    return total <= 10 ? "Xỉu" : "Tài";
}

function tinhPattern(history) {
    // Chỉ hiển thị 10 kết quả gần nhất
    return history.slice(0, 10).map(h => h.Ket_qua === "Tài" ? "T" : "X").join('');
}

/**
 * Tính chiều dài của chuỗi (streak) Tài hoặc Xỉu hiện tại.
 * @param {Array} history - Mảng lịch sử kết quả.
 * @returns {object} { type: 'Tài'/'Xỉu'/'Chưa có', count: number }
 */
function tinhChuoiHienTai(history) {
    if (history.length === 0) return { type: "Chưa có", count: 0 };

    const recentResult = history[0].Ket_qua;
    let count = 0;

    for (const item of history) {
        if (item.Ket_qua === recentResult) {
            count++;
        } else {
            break; // Chuỗi bị đứt
        }
    }
    return { type: recentResult, count: count };
}

// ====================== THUẬT TOÁN PHÂN TÍCH MẪU NÂNG CAO ======================
function duDoanTaiXiu(history) {
    if (history.length < 5) return "Chưa đủ dữ liệu";

    const chuoi = tinhChuoiHienTai(history);
    const currentType = chuoi.type;
    const currentCount = chuoi.count;

    // --- Logic Phân Tích Mẫu Cơ Bản: Bắt Cầu và Phá Cầu Ngưỡng ---
    
    // 1. Phá Cầu (Break Trend) - Dự đoán phá chuỗi khi chuỗi dài từ 4 lần trở lên
    if (currentCount >= 4) {
        console.log(`[Dự Đoán] Phá cầu ${currentType} dài ${currentCount}`);
        return currentType === "Tài" ? "Xỉu" : "Tài";
    } 
    
    // 2. Bắt Cầu (Follow Trend) - Dự đoán tiếp tục theo chuỗi khi chuỗi dài 2 hoặc 3 lần
    else if (currentCount >= 2 && currentCount <= 3) {
        console.log(`[Dự Đoán] Bắt cầu ${currentType} dài ${currentCount}`);
        return currentType; // Dự đoán tiếp tục theo chuỗi
    } 
    
    // 3. Chuỗi Ngắn/Mới Bắt Đầu (Count = 1 hoặc 0) - Dùng phân tích tần suất lặp lại 3 phiên trước
    else {
        // Logic dựa trên tần suất lặp lại 3 phiên trước (giữ lại từ code ban đầu)
        const pattern = history.slice().reverse().map(h => h.Ket_qua === "Tài" ? "T" : "X").join('');
        const last3 = pattern.slice(-3);

        let freq_T = 0;
        let freq_X = 0;

        for (let i = 0; i < pattern.length - 3; i++) {
            if (pattern.slice(i, i + 3) === last3) {
                const nextChar = pattern[i + 3];
                if (nextChar === "T") freq_T++;
                else freq_X++;
            }
        }
        
        console.log(`[Dự Đoán] Chuỗi ngắn, dùng phân tích tần suất: T=${freq_T}, X=${freq_X}`);

        if (freq_T > freq_X) return "Tài";
        else if (freq_X > freq_T) return "Xỉu";
        else {
            // Trường hợp tần suất bằng nhau, dự đoán đảo ngược kết quả gần nhất.
            const recent = history[0].Ket_qua;
            return recent === "Xỉu" ? "Tài" : "Xỉu";
        }
    }
}


function updateResult(store, history, result) {
    Object.assign(store, result);
    history.unshift({...result});
    if (history.length > MAX_HISTORY) history.pop();
    store.TX_Pattern = tinhPattern(history);
    store.Du_doan = duDoanTaiXiu(history);
}

// ====================== POLLING TÀI XỈU MD5 ======================
async function pollTaiXiuMd5() {
    const url = `https://jakpotgwab.geightdors.net/glms/v1/notify/taixiu?platform_id=g8&gid=vgmn_101`;

    while (true) {
        try {
            const res = await axios.get(url, { headers: { 'User-Agent': 'Node-Proxy/1.0' }, timeout: 10000 });
            const data = res.data;

            if (data.status === 'OK' && Array.isArray(data.data)) {
                for (const game of data.data) {
                    const cmd = game.cmd;

                    if (cmd === 2006) {
                        const sid = game.sid;
                        const { d1, d2, d3 } = game;

                        if (sid && sid !== last_sid_101 && [d1, d2, d3].every(x => x != null)) {
                            last_sid_101 = sid;
                            const total = d1 + d2 + d3;
                            const ket_qua = getTaiXiu(d1, d2, d3);

                            const result = { Phien: sid, Xuc_xac_1: d1, Xuc_xac_2: d2, Xuc_xac_3: d3, Tong: total, Ket_qua: ket_qua, id: "anhbantool1" };
                            updateResult(latest_result_101, history_101, result);
                            console.log(`[MD5] Phiên ${sid} - Tổng: ${total}, Kết quả: ${ket_qua}, Dự đoán: ${latest_result_101.Du_doan}`);
                        }
                    }
                }
            }
        } catch (err) {
            console.error(`Lỗi khi lấy dữ liệu MD5:`, err.message);
            await new Promise(r => setTimeout(r, RETRY_DELAY));
        }

        await new Promise(r => setTimeout(r, POLL_INTERVAL));
    }
}

// ====================== ROUTES ======================
app.get('/api/taixiumd5', (req, res) => {
    res.json(latest_result_101);
});

app.get('/api/history', (req, res) => {
    res.json({ taixiumd5: history_101 });
});

app.get('/', (req, res) => {
    res.send("🎲 API Server for TaiXiu MD5 is running. Endpoints: /api/taixiumd5, /api/history");
});

// ====================== START POLLING & SERVER ======================
console.log("🚀 Khởi động hệ thống TX MD5...");
pollTaiXiuMd5();

app.listen(PORT, () => {
    console.log(`✅ Server TX MD5 running on port ${PORT}`);
});
