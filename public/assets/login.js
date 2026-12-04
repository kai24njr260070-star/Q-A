const form = document.getElementById("login-form");
const passwordInput = document.getElementById("password");
const loginButton = document.getElementById("login-button");
const errorBox = document.getElementById("login-error");
const toggleButton = document.getElementById("password-toggle");
const iconShow = toggleButton?.querySelector(".icon-show");
const iconHide = toggleButton?.querySelector(".icon-hide");

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
  passwordInput.setAttribute("aria-invalid", "true");
}

function clearError() {
  errorBox.hidden = true;
  errorBox.textContent = "";
  passwordInput.removeAttribute("aria-invalid");
}

toggleButton?.addEventListener("click", () => {
  const show = passwordInput.type === "password";
  passwordInput.type = show ? "text" : "password";
  toggleButton.setAttribute("aria-pressed", String(show));
  toggleButton.setAttribute(
    "aria-label",
    show ? "パスワードを隠す" : "パスワードを表示",
  );
  if (iconShow) iconShow.hidden = show;
  if (iconHide) iconHide.hidden = !show;
  passwordInput.focus();
});

passwordInput?.addEventListener("input", clearError);

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  clearError();

  const password = passwordInput.value;
  if (!password) {
    showError("パスワードを入力してください。");
    passwordInput.focus();
    return;
  }

  loginButton.disabled = true;
  loginButton.textContent = "ログインしています...";

  try {
    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
      credentials: "same-origin",
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      showError(data?.error || "ログインできませんでした。");
      passwordInput.select();
      return;
    }

    window.location.href = "/admin";
  } catch {
    showError("通信に失敗しました。時間をおいてもう一度お試しください。");
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "ログイン";
  }
});
