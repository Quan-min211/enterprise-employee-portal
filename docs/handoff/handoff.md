# HANDOFF — Bàn Giao Trạng Thái Đồ Án (Enterprise Employee Portal)

> **Cập nhật lần cuối:** 18/12/2026  
> **Dự án:** Cổng Thông Tin Nội Bộ Nhân Viên — Công ty TNHH Công nghiệp Fu Sheng (Việt Nam)  
> **Tài liệu bắt buộc đọc đầu tiên cho phiên chat mới:**
> 1. `AGENTS.md` (luật bắt buộc: 100% Semantic HTML5, không Tailwind, ES Modules, Sequelize ORM, không raw SQL trong business logic)
> 2. `docs/SYSTEM_CONTEXT.md` (kiến trúc hệ thống, endpoints, migrations `001`–`012`)
> 3. `docs/SECURITY_PENTEST_AUDIT.md` (báo cáo Pentest & lộ trình 4 giai đoạn nâng cấp bảo mật)

---

## 1. Trạng Thái Hiện Tại Đồ Án

- **Tính năng nghiệp vụ cốt lõi & nâng cao (`docs/improve.md`):** Đã hoàn thiện đầy đủ:
  - Quản lý Nhân sự, Phòng ban (đã tích hợp khóa ngoại `manager_id` + đồng bộ phân quyền Manager toàn hệ thống).
  - Quản lý Nghỉ phép & Tăng ca (OT): tự động tính ngày công loại trừ Chủ nhật & ngày lễ (`holidays`), tự động kiểm tra hạn mức và khấu trừ phép năm (`leave_balances`) trong ACID transaction khi duyệt đơn, lưu vết & hiển thị dòng thời gian phê duyệt (`leave_approval_logs`).
  - Dashboard báo cáo theo vai trò: thống kê đơn theo 12 tháng, top phòng ban OT, tỷ lệ duyệt/từ chối, báo cáo sử dụng/tồn quỹ phép năm, xuất báo cáo CSV chuẩn UTF-8 BOM.
  - Quản trị Audit Logs truy vết theo IP, User-Agent, Request ID (UUID v4) và cơ chế xóa mềm (`paranoid` / `deleted_at`).
- **Cơ sở dữ liệu & Triển khai (Production):**
  - Đã có **12 bản migration** (`001_initial_schema.js` → `012_add_token_version.js`).
  - Khi khởi động với `DB_SYNC=false` (môi trường Render/Production), `server/server.js` đã tự động chạy `migrateUp()` trước khi mở cổng HTTP để đồng bộ schema an toàn lên TiDB Cloud.
- **Tiến độ Kiểm toán Bảo mật & Pentest (`docs/SECURITY_PENTEST_AUDIT.md`):**
  - **Đã hoàn thành 15 / 15 hạng mục** (`SEC-01` → `SEC-15` — 100% lộ trình vá lỗi):
    - **Giai đoạn 1 (Critical/High Quick Wins):** Hoàn thành **5/5** (`SEC-01`, `SEC-02`, `SEC-03`, `SEC-05`, `SEC-06`).
    - **Giai đoạn 2 (Auth, Session & Data Privacy):** Hoàn thành **5/5** (`SEC-04`, `SEC-07`, `SEC-08`, `SEC-09`, `SEC-12`).
    - **Giai đoạn 3 (Infra, Docker, Nginx, CI/CD & Frontend Guards):** Hoàn thành **5/5** (`SEC-10`, `SEC-11`, `SEC-13`, `SEC-14`, `SEC-15`).
    - **Giai đoạn 4 (Kiểm thử Pentest & Nghiệm thu Bảo mật):** Hoàn thành **5/5** (`first-time-password.test.js`, `jwtRevocation.test.js`, `cors.test.js`, `csvInjection.test.js`, và cấu hình/kiểm thử nghiệm thu OWASP ZAP Baseline `security/zap-rules.tsv` + `security/run-zap-baseline.ps1` + `owaspZapBaseline.test.js`).

---

## 2. Việc Đã Làm Xong Kèm Theo File Bằng Chứng

### 2.1. Phân hệ Nghiệp vụ & Báo cáo
1. **Dashboard Báo cáo Quỹ phép Đã dùng / Còn lại:**
   - Backend: `server/src/controllers/dashboardController.js` (`getLeaveBalanceStats`), `server/src/routes/dashboardRoutes.js`
   - Frontend: `client/src/components/LeaveBalanceReportPanel.jsx`, `client/src/pages/Dashboard.jsx`
   - Test: `server/src/tests/dashboardLeaveBalance.test.js`, `client/src/tests/smoke.test.jsx`
2. **Đối soát hạn mức khi nộp đơn & Tự động trừ phép năm khi duyệt (`leave_balances`):**
   - Code: `server/src/controllers/leaveController.js`, `server/src/controllers/leaveBalanceController.js`
   - Test: `server/src/tests/leaveBalanceSync.test.js`
3. **Hoàn thiện kiểm thử Quản lý Ngày lễ & loại trừ ngày công (`holidays`):**
   - Code: `server/src/controllers/holidayController.js`
   - Test: `server/src/tests/holidays.test.js`
4. **API & Giao diện Timeline Lịch sử Phê duyệt Đơn (`leave_approval_logs`):**
   - Backend: `GET /api/leaves/:id/logs` tại `server/src/controllers/leaveController.js`, `server/src/routes/leaveRoutes.js`
   - Frontend: Modal `<dialog>` timeline trong `client/src/pages/LeaveRequests.jsx`, `client/src/api/leavesApi.js`, `client/src/styles/main.css`
   - Test: `server/src/tests/leaveApprovalLogs.test.js` (gồm cả test khóa ngoại `CASCADE` và `SET NULL`)
5. **Tích hợp `departments.manager_id` & Đồng bộ phạm vi Manager toàn hệ thống:**
   - Code: `server/src/utils/departmentScope.js`, `server/src/controllers/departmentController.js`, `server/src/routes/departmentRoutes.js`, `client/src/pages/Departments.jsx` (cùng các controller `leave`, `leaveBalance`, `report`, `dashboard`, `employee`)
   - Test: `server/src/tests/departmentManagerScope.test.js`
6. **Tự động chạy Migration khi deploy Render (`DB_SYNC=false`) & Nhật ký thực tập:**
   - Code: `server/server.js` (gọi `migrateUp()` từ `server/src/migrations/run.js`)
   - Nhật ký: `docs/diary/w11_12.md` (đã thay nội dung seed giả lập Tuần 12 bằng 3 phân hệ nghiệp vụ lõi)

### 2.2. Kiểm toán Bảo mật & Vá Lỗ Hổng Pentest (`SEC-01` → `SEC-15`)
- **Báo cáo tổng thể:** `docs/SECURITY_PENTEST_AUDIT.md`
- **[SEC-01] Chặn CORS wildcard `.vercel.app` & `*`:**
  - Code: `server/server.js` (`parseAllowedOrigins`, `isOriginAllowed`)
  - Test: `server/src/tests/cors.test.js`
- **[SEC-02] Chặn seed tài khoản mặc định (`Admin@123`) trên Production & thêm CLI tạo Admin:**
  - Code: `server/src/config/seed.js`, `server/server.js`, `server/src/seeders/003_demo_accounts.js`, `render.yaml`, `server/scripts/create-admin.js`
  - Test: `server/src/tests/seedGuard.test.js`
- **[SEC-03] Cưỡng chế đổi mật khẩu lần đầu (`checkMustChangePassword`) trên toàn bộ API & UI:**
  - Backend: 9 file trong `server/src/routes/*.js` (chỉ mở `/api/auth/*` và `PUT /api/employees/me/password`)
  - Frontend: `client/src/App.jsx`, `client/src/api/axiosClient.js`, `client/src/pages/Profile.jsx`
  - Test: `server/src/tests/first-time-password.test.js`
- **[SEC-04] Thu hồi JWT phía Server tức thì qua `token_version` (Logout / Khóa TK / Đổi Role / Đổi MK):**
  - Code: `server/src/migrations/012_add_token_version.js`, `server/src/models/User.js`, `server/src/middleware/auth.js`, `server/src/controllers/authController.js`, `server/src/controllers/employeeController.js`
  - Test: `server/src/tests/jwtRevocation.test.js`
- **[SEC-05] Xóa fallback secret gán cứng trong CSRF & Fail-Closed ở Production:**
  - Code: `server/src/middleware/csrf.js` (`resolveCsrfSecret`)
  - Test: `server/src/tests/csrf.test.js`
- **[SEC-06] Vô hiệu hóa CSV Formula Injection (CWE-1236) trên cả 4 API xuất CSV:**
  - Code: `server/src/utils/csv.js`, áp dụng tại `leaveController.js`, `employeeController.js`, `auditLogController.js`, `reportController.js`
  - Test: `server/src/tests/csvInjection.test.js`
- **[SEC-07] Phân tách trường dữ liệu danh bạ & chặn BOLA/IDOR trên `GET /api/employees/:id`:**
  - Code: `server/src/controllers/employeeController.js` (`directoryAttributes` vs `detailedAttributes`), `server/src/controllers/authController.js`, `client/src/pages/Employees.jsx`, `client/src/api/axiosClient.js`
  - Test: `server/src/tests/employees.test.js`
- **[SEC-08] Chống User Enumeration & Timing Attack khi đăng nhập:**
  - Code: `server/src/controllers/authController.js` (`INVALID_CREDENTIALS_MESSAGE` + `DUMMY_PASSWORD_HASH`)
  - Test: `server/src/tests/auth.test.js`, `server/src/tests/account-lockout.test.js`
- **[SEC-09] Rate limit riêng (5 lần / 15 phút theo userId) & ghi Audit Log khi đổi mật khẩu sai:**
  - Code: `server/src/routes/employeeRoutes.js` (`passwordChangeLimiter`), `server/src/controllers/employeeController.js`
  - Test: `server/src/tests/passwordChangeRateLimit.test.js`
- **[SEC-10] Chống giả mạo `X-Forwarded-For` vượt Rate Limit & làm sai lệch Audit Log / Server Logs:**
  - Code: `server/src/utils/auditLogger.js` (`normalizeIp`, `extractClientIp` qua `req.ip` + `net.isIP`), `server/src/middleware/errorHandler.js`, `server/server.js` (`resolveTrustProxy(process.env.TRUST_PROXY)`), `client/nginx.conf`, `render.yaml`, `docker-compose.yml`, `server/.env.example`
  - Test: `server/src/tests/clientIpSpoofing.test.js`, `server/src/tests/audit-log-traceability.test.js`
- **[SEC-11] Cứng hóa HTTP Security Headers (CSP, HSTS, X-Frame-Options, Permissions-Policy) trên Nginx & Vercel:**
  - Code: `client/nginx.conf` (`server_tokens off`, 6 security headers ở `server {}` + `proxy_hide_header` trên `/api/`), `client/vercel.json`
  - Test: `client/src/tests/securityHeaders.test.js`
- **[SEC-12] Escape ký tự đại diện SQL `Op.like` (`%`, `_`, `\`) & siết chặt validate nghiệp vụ đầu vào:**
  - Code: `server/src/utils/sqlSearch.js` (`escapeLikePattern`, `buildSafeLikePattern`), `server/src/controllers/employeeController.js`, `server/src/controllers/leaveController.js`, `server/src/routes/leaveRoutes.js` (`end_date >= start_date`, `ot_hours` `0.5`–`24` & chặn trên đơn `leave`), `server/src/routes/employeeRoutes.js` (`avatar_url` chỉ nhận `http`/`https`, hỗ trợ xóa về `null`)
  - Test: `server/src/tests/inputValidationAndLikeEscape.test.js`
- **[SEC-13] Cứng hóa Docker Compose, khóa cổng MySQL & chạy Container quyền non-root:**
  - Code: `docker-compose.yml` (`127.0.0.1:3306:3306`, `${VAR:?...}`, `no-new-privileges:true`, `5173:8080`), `server/Dockerfile` (`npm ci --omit=dev`, `USER node`, `HEALTHCHECK`), `client/Dockerfile` & `client/nginx.conf` (`npm ci`, `USER nginx` cổng `8080`, `HEALTHCHECK`), `server/.dockerignore`, `client/.dockerignore`, `.env.example`
  - Test: `server/src/tests/dockerHardening.test.js`
- **[SEC-14] Vá lỗ hổng thư viện chuỗi cung ứng (`axios`, `express`, `vite`) & tích hợp Quét Bảo Mật CI/CD:**
  - Code: `server/package.json` (`express ^4.21.2`, `express-validator ^7.3.0`, `mysql2 ^3.12.0` + `overrides`), `client/package.json` (`axios ^1.13.6`, `vite ^5.4.21`, `react-router-dom ^6.30.1` + `overrides`), `.github/workflows/ci.yml` (`permissions: contents: read`, `npm audit --audit-level=high`, job `secret-scan` Gitleaks), `.gitleaks.toml`
  - Test: `server/src/tests/supplyChainSecurity.test.js`
- **[SEC-15] Tách biệt xử lý `401` / `403` trên Axios Client & hoàn thiện Route Guards Frontend (`must_change_password`, `/departments`, `/audit-logs`):**
  - Code: `client/src/api/axiosClient.js` (`handleApiResponseError`), `client/src/App.jsx` (`RequireRole`, `ProtectedLayout`)
  - Test: `client/src/tests/routeGuardsAndAxios.test.jsx`
- **[Stage 4 — DAST / OWASP ZAP Baseline] Cứng hóa triệt để cảnh báo Medium/High & tự động hóa quét OWASP ZAP:**
  - Code: `server/server.js` (strict `helmet` API CSP `default-src 'none'`, `frameguard: deny`, `Cache-Control: no-store`, `Permissions-Policy`, `100kb` JSON limit), `security/zap-rules.tsv`, `security/run-zap-baseline.ps1`
  - Test: `server/src/tests/owaspZapBaseline.test.js`

---

## 3. Các Bước Tiếp Theo (Theo Thứ Tự Ưu Tiên)

1. **Trạng thái hoàn tất:** Toàn bộ **15/15 hạng mục (`SEC-01` → `SEC-15`)** và **5/5 bước nghiệm thu Giai đoạn 4** trong `docs/SECURITY_PENTEST_AUDIT.md` đã hoàn thành 100%. Sẵn sàng chạy full CI/CD và đóng gói báo cáo tổng kết thực tập / khóa luận.

---

## 4. Chỗ Chờ Tôi Quyết Định

1. **Biến môi trường trên Render Dashboard (liên quan SEC-01 & SEC-02):**
   - Xác nhận `CLIENT_URL` trên Render đã điền đúng domain chính thức của Vercel (ví dụ `https://enterprise-employee-portal.vercel.app`) chưa? Nếu bạn cần dùng thêm link preview riêng của Vercel, hãy quyết định có thêm domain preview đó vào `CLIENT_URL` hay không (vì wildcard `*.vercel.app` đã khóa).
   - Xác nhận `DB_SEED=false` và `DB_SYNC=false` trên Render Dashboard.
2. **Mức độ chặt của `Content-Security-Policy` (CSP) ở SEC-11:**
   - Hiện tại `avatar_url` cho phép người dùng dán URL ảnh bên ngoài (`https://...`). Bạn muốn CSP `img-src` cho phép tải ảnh HTTPS bất kỳ (`img-src 'self' data: https:;`) để không gãy tính năng avatar URL, hay chỉ khóa nội bộ `'self' data:`?
3. **Phạm vi nâng cấp thư viện ở SEC-14:**
   - Bạn muốn chỉ nâng cấp bản vá an toàn trong cùng major version (`express ^4.21.2`, `vite ^5.4.x`, `axios ^1.8.x` — ít rủi ro breaking change nhất cho CI/CD), hay nâng lên major mới hơn (Express 5 / Vite 6)? *(Khuyến nghị: giữ cùng major để đảm bảo 100% tương thích).*

---

## 5. Các Bẫy Và Lỗi Đã Gặp (Lưu Ý Quan Trọng Cho Agent Mới)

1. **Môi trường Terminal của Agent không chạy được `run_command` PowerShell trực tiếp:**
   - Trong workspace Windows này, tool `run_command` báo lỗi `exec: "...\\powershell": executable file not found in %PATH%`. **Không tốn lượt thử lại `run_command`**, hãy kiểm tra kỹ bằng đọc/phân tích mã nguồn và cung cấp lệnh PowerShell copy-paste chuẩn cho người dùng chạy kiểm chứng.
2. **ESLint cực kỳ nghiêm ngặt trong CI (`eqeqeq`, `prefer-const`, `no-undef`, `no-unused-vars`):**
   - Không bao giờ dùng `!=` hay `==` (kể cả `!= null` — hãy dùng `!== null && !== undefined` hoặc toán tử `??`).
   - Kiểm tra kỹ biến thừa sau khi refactor (đã từng bị lỗi `managerDeptId` không dùng/chưa khai báo ở `dashboardController.js` & `reportController.js` và import thừa `LeaveRequest` ở `holidays.test.js`).
3. **Bẫy tương thích ngược `token_version` trong các bộ test cũ (SEC-04):**
   - Nhiều file test cũ tự ký JWT trực tiếp bằng `jwt.sign({ id, email, role, name, must_change_password: false })` mà **không có trường `token_version`**.
   - Trong `verifyToken` (`server/src/middleware/auth.js`), bắt buộc dùng `const tokenVersion = decoded.token_version ?? 0;` để các test cũ (khi `user.token_version === 0`) vẫn chạy xanh, đồng thời ngay khi `user.token_version` tăng lên `>= 1` thì mọi token cũ vẫn bị thu hồi hoàn toàn.
4. **Bẫy `express-rate-limit` v8 (`^8.7.0`) với IPv6 (`ERR_ERL_KEY_GEN_IPV6`):**
   - Nếu viết custom `keyGenerator` có truy cập `req.ip` mà không bọc qua `ipKeyGenerator` của `express-rate-limit` v8, thư viện sẽ ném `ValidationError` khi khởi tạo. Khi giới hạn theo tài khoản đã đăng nhập (như `passwordChangeLimiter`), đặt middleware **sau `verifyToken`** và tạo key chỉ từ `req.user.id` (không đụng tới `req.ip`), kèm `skip` theo `NODE_ENV === 'test' && !req.headers['x-test-rate-limit']`.
5. **Bẫy Flaky Test khi kiểm tra chữ ký HMAC hex (`csrf.test.js`):**
   - Khi tạo chuỗi hex giả mạo để test chữ ký sai, không gán cứng `'b' + sig.slice(1)` (xác suất 1/16 ký tự đầu vốn đã là `'b'` làm test fail ngẫu nhiên trên CI). Luôn đảo ký tự: `(val[0] === 'a' ? 'b' : 'a') + val.slice(1)`.
6. **Bẫy trùng lặp text trên Frontend Smoke Test (`client/src/tests/smoke.test.jsx`):**
   - `Dashboard` có nhiều chỗ xuất hiện cụm `/Ngày Phép Còn Lại/i`. Khi viết test hoặc thêm panel mới trên Dashboard, lưu ý dùng `getAllByText` hoặc đặt nhãn riêng biệt để không làm vỡ `smoke.test.jsx`.
7. **Bẫy thiếu cột mới trên TiDB Production khi `DB_SYNC=false`:**
   - Mọi thay đổi bảng DB (như thêm cột mới) **bắt buộc** phải tạo file migration đánh số tiếp theo (`013_...js`) viết theo kiểu idempotent (`safeQuery` bỏ qua lỗi `Duplicate column`), để `migrateUp()` trong `server/server.js` tự động cập nhật DB trên Render khi redeploy.
