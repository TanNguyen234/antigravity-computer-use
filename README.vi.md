<div align="center">
  <img src="assets/logo.svg" alt="Logo antigravity-computer-use" width="96" height="96" />
  <h1>antigravity-computer-use</h1>
  <p>
    <strong>Plugin tự động hóa Desktop Windows chạy nền &amp; MCP Wrapper bảo mật cao cho <code>cua-driver</code></strong>
  </p>
  <p>
    <a href="README.md">English</a> ·
    <a href="README.vi.md"><strong>Tiếng Việt</strong></a> ·
    <a href="https://github.com/TanNguyen234/antigravity-browser-use">Plugin đi kèm: Browser Use</a>
  </p>
  <p>
    <a href="https://github.com/TanNguyen234/antigravity-computer-use/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TanNguyen234/antigravity-computer-use/ci.yml?branch=main&label=CI" alt="Trạng thái CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Giấy phép MIT" /></a>
    <img src="https://img.shields.io/badge/MCP-stdio-38BDF8.svg" alt="MCP stdio" />
    <img src="https://img.shields.io/badge/tools-63%20%E2%86%92%2036%20desktop-6366F1.svg" alt="63 xuống 36 tool desktop" />
    <img src="https://img.shields.io/badge/dependencies-0%20npm-10B981.svg" alt="0 dependency npm" />
    <img src="https://img.shields.io/badge/platform-Windows%2010%2F11%20%7C%20macOS%20%7C%20Linux-64748B.svg" alt="Nền tảng" />
  </p>
  <p>
    <img src="assets/banner.png" alt="Banner giới thiệu antigravity-computer-use" width="100%" />
  </p>
</div>

---

Driver desktop gốc thường phơi bày hơn 60 tool dư thừa, không có hàng rào chặn các phần mềm nhạy cảm hoặc phím tắt nguy hiểm, và không có dấu hiệu trực quan cho biết AI đang thao tác lên cửa sổ nào.

**`antigravity-computer-use`** đóng gói [`cua-driver`](https://github.com/trycua/cua) thành một Antigravity plugin và MCP server độc lập chuyên cho Desktop. Plugin tự động lọc từ **63 xuống còn 36 tool Desktop cốt lõi**, trang bị **cổng bảo mật `PreToolUse` 3 tầng** (kiểm tra đệ quy cả bên trong QuickJS `run_script`), kèm sẵn **bộ playbook xử lý UWP / Electron / gõ tiếng Việt IME**, và hiển thị **viền kính Win32 bám đúng cửa sổ đích** — đặc biệt là **100% mã nguồn sạch, không chứa file `.exe` trong Git**.

> Cần tự động hóa **trình duyệt Google Chrome thật đã đăng nhập sẵn**? Hãy cài thêm plugin tách biệt đi kèm: **[`TanNguyen234/antigravity-browser-use`](https://github.com/TanNguyen234/antigravity-browser-use)**.

---

## Điểm khác biệt so với dùng `cua-driver` thô

| Tính năng | `cua-driver` gốc | `antigravity-computer-use` |
| :--- | :--- | :--- |
| **Số lượng MCP Tool** | 63 tool (lẫn lộn desktop, browser, quay video/ffmpeg) | **36 tool Desktop** (gọn hơn 43%, cắt bớt mô tả dài dòng) |
| **Cổng bảo mật** | Không có lớp kiểm duyệt ở hook | **Cổng `PreToolUse` 3 tầng**: chặn cứng trình quản lý mật khẩu, app ngân hàng/crypto, `regedit`/UAC/Admin shell và phím tắt nguy hiểm (`Win+R`, `Alt+F4`, `Shift+Del`) ngay cả trong QuickJS `run_script` |
| **Viền trực quan** | Không có | **Viền kính Win32 Style-A** (`#38BDF8 → #6366F1`) bám Z-order ngay trên cửa sổ đích (không ép `WS_EX_TOPMOST`), tự ẩn khi bị che hoặc khi lỗi |
| **Độ tin cậy mã nguồn** | Tùy cấu hình | **100% mã nguồn sạch** (không commit `.exe`; tự biên dịch ngầm `agy-border-overlay.cs` trên Windows bằng `csc.exe` có sẵn) |
| **Kinh nghiệm thực chiến Windows** | Chung chung | Tích hợp sẵn quy tắc cho **UWP/AUMID**, **Electron**, **UniKey/EVKey tiếng Việt**, **HiDPI `zoom`**, và **batching `run_steps` / `run_script`** |
| **Cài đặt & Di động** | Tự cấu hình đường dẫn | Không cần `npm install` (Node 18+ thuần), dùng `${PLUGIN_ROOT}` & tự tìm `cua-driver` đa hệ điều hành |

---

## Kiến trúc tổng quan

```mermaid
flowchart LR
    Agent["AI Agent<br/>(Antigravity / Claude Code / Cursor)"] --> Rules["rules/AGENTS.md + skills/computer-use<br/>(Ưu tiên UIA, batch run_steps, chuẩn IME)"]
    Rules --> Gate["PreToolUse / PostToolUse Hooks<br/>(Cổng bảo mật 3 tầng + Grant 24h)"]
    Gate --> Wrapper["cua-desktop-wrapper.mjs<br/>(Lọc 63 → 36 tool, bám HWND)"]
    Wrapper --> Driver["cua-driver mcp<br/>(UIA chạy nền + QuickJS)"]
    Wrapper -. "Windows (cache qua csc.exe)" .-> Overlay["agy-border-overlay.cs<br/>(Viền kính 2px, bám Z-order)"]
```

---

## Cài đặt nhanh trong 60 giây

### Yêu cầu trước khi cài
1. **Node.js 18+** (`node --version`)
2. Đã cài **`cua-driver`**:
   - **Windows (PowerShell)**:
     ```powershell
     irm https://cua.ai/driver/install.ps1 | iex
     ```
   - **macOS / Linux**:
     ```bash
     /bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"
     ```

### Cách 1 — Cài làm Plugin cho Antigravity (Khuyên dùng)

Chạy script cài đặt tự động trong PowerShell (tự copy vào `~/.gemini/config/plugins/computer-use` và biên dịch trước viền kính Win32 vào cache):

```powershell
git clone https://github.com/TanNguyen234/antigravity-computer-use.git
cd antigravity-computer-use
./scripts/install.ps1
```

Sau đó mở mục **Customizations → Plugins** trong Antigravity để bật **Computer Use (Windows Desktop)**.

### Cách 2 — Dùng làm MCP Server cho Claude Code, Cursor, Codex

Trỏ cấu hình MCP tới `scripts/cua-desktop-wrapper.mjs` (không cần `npm install`):

```json
{
  "mcpServers": {
    "cua-desktop": {
      "command": "node",
      "args": ["/DUONG_DAN_TUYET_DOI/antigravity-computer-use/scripts/cua-desktop-wrapper.mjs", "mcp"],
      "env": {
        "AGY_BORDER_ENABLED": "true",
        "AGY_COMPACT_TOOLS": "true"
      }
    }
  }
}
```

Hoặc thêm nhanh bằng Claude Code CLI:

```bash
claude mcp add cua-desktop -- node /DUONG_DAN_TUYET_DOI/antigravity-computer-use/scripts/cua-desktop-wrapper.mjs mcp
```

---

## Mô hình Bảo mật 3 Tầng

Mọi lệnh gọi MCP đều đi qua `scripts/pre-tool-use.mjs` trước khi chạm tới `cua-driver`:

| Tầng | Quyết định | Phạm vi kiểm soát |
| :--- | :--- | :--- |
| **Tầng 1** | `deny` *(Chặn vĩnh viễn)* | Trình quản lý mật khẩu (`1Password`, `Bitwarden`, `KeePassXC`, `LastPass`, `Credential Manager`), app ngân hàng & ví crypto (URL trong `url`/`urls` và `launch_app.additional_arguments` được kiểm tra theo đúng hostname để không chặn nhầm đường dẫn thường), công cụ hệ thống (`regedit`, `UAC`, `Task Manager`, `Administrator: PowerShell`), phím tắt nguy hiểm (`Win+R`, `Win+X`, `Win+L`, `Alt+F4`, `Ctrl+Alt+Del`, `Ctrl+Shift+Esc`, `Shift+Del`) kể cả trong `run_steps` hoặc QuickJS `run_script`, và URL độc hại (`javascript:`, `ms-msdt:`, `search-ms:`, `data:text/html`) trong `launch_app`. |
| **Tầng 2** | `allow` *(Tự động cho phép)* | Các thao tác chỉ đọc & kiểm tra trạng thái: `list_apps`, `list_windows`, `get_window_state`, `verify_state`, `zoom`, `health_report`, `scroll`/`move_cursor` phạm vi cửa sổ, và `run_steps` chỉ chứa kiểm tra. |
| **Tầng 3** | `force_ask` *(Hỏi 1 lần/chat)* | Thao tác tương tác đầu tiên trong cuộc hội thoại sẽ hỏi xác nhận (gắn nhãn `[FOREGROUND FOCUS ESCALATION]` hoặc `[DESKTOP POINTER ESCALATION]` nếu có nâng quyền focus/chuột). Sau khi hoàn tất, các thao tác an toàn tiếp theo trong cùng đoạn chat sẽ tự chạy trong 24 giờ, trong khi Tầng 1 vẫn luôn bị chặn cứng. |

---

## Biến môi trường cấu hình (`mcp_config.json`)

| Biến | Mặc định | Mô tả |
| :--- | :--- | :--- |
| `AGY_CUA_BIN` | Tự dò tìm | Chỉ định đường dẫn tới `cua-driver` (mặc định tự tìm trong `PATH` và thư mục cài đặt chuẩn). |
| `AGY_COMPACT_TOOLS` | `true` | Ẩn 12 tool browser + 15 tool phụ (`63 → 36`) và rút gọn mô tả dài dòng. |
| `AGY_BORDER_ENABLED` | `true` | Bật/tắt viền kính Win32 (`false` để tắt). |
| `AGY_BORDER_COLOR` | `#38BDF8` | Màu bắt đầu của viền gradient (hex). |
| `AGY_BORDER_COLOR_END` | `#6366F1` | Màu kết thúc của viền gradient (hex). |
| `AGY_BORDER_BADGE` | `true` | Hiện nhãn trạng thái nhỏ gọn (`bottom-right`, `bottom-left`, `top-right`). |
| `AGY_BORDER_LABEL` | `Antigravity` | Chữ hiển thị trên nhãn viền. |
| `AGY_BORDER_IDLE_MS` | `30000` | Tự ẩn viền sau khoảng thời gian chờ (ms). |
| `AGY_SC_MAX_CHARS` | `12000` | Giới hạn ký tự khi phản chiếu `structuredContent` (đưa key ưu tiên lên đầu, giữ nguyên field `*data*` dạng text thuần, và cắt 40% đầu + 60% cuối khi vượt ngưỡng). |

---

## Chạy kiểm thử

```bash
npm test
# hoặc chạy trực tiếp:
node scripts/test-cua-desktop-wrapper.mjs
node scripts/test-pre-tool-use.mjs
```

---

## Hệ sinh thái đi kèm

- **[`antigravity-browser-use`](https://github.com/TanNguyen234/antigravity-browser-use)** — Plugin chuyên biệt cho Chrome thật đã đăng nhập (`21` tool browser, giữ nguyên cookie, tự động `semantic_v2` nén ~75–85% token, viền kính tự ẩn khi bạn chuyển tab).
- **[`trycua/cua`](https://github.com/trycua/cua)** — Bộ Cua Driver mã nguồn mở làm nền tảng điều khiển hệ điều hành.
