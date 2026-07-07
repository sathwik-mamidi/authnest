document.addEventListener("DOMContentLoaded", () => {
  const deleteAccountBtn = document.getElementById("deleteAccountBtn");
  const deleteAccountModal = document.getElementById("deleteAccountModal");
  const cancelDeleteAccountBtn = document.getElementById(
    "cancelDeleteAccountBtn"
  );
  const confirmDeleteAccountBtn = document.getElementById(
    "confirmDeleteAccountBtn"
  );
  const logoutBtn = document.getElementById("logout");

  deleteAccountBtn.addEventListener("click", () => {
    deleteAccountModal.classList.remove("hidden");
    deleteAccountModal.classList.add("flex");
  });

  cancelDeleteAccountBtn.addEventListener("click", () => {
    deleteAccountModal.classList.add("hidden");
    deleteAccountModal.classList.remove("flex");
  });

  confirmDeleteAccountBtn.addEventListener("click", async () => {
    try {
      const response = await fetch("/api/user/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json();

      if (data.success) {
        showMessage("Your account has been successfully deleted.", "success");
        setTimeout(() => {
          window.location.href = "/";
        }, 2000);
      } else {
        throw new Error(data.error || "Failed to delete account");
      }
    } catch (error) {
      console.error("Error deleting account:", error);
      showMessage(
        "An error occurred while deleting your account. Please try again.",
        "error"
      );
    }
  });

  deleteAccountModal.addEventListener("click", (e) => {
    if (e.target === deleteAccountModal) {
      deleteAccountModal.classList.add("hidden");
      deleteAccountModal.classList.remove("flex");
    }
  });

  const handleLogout = async () => {
    try {
      const response = await fetch("/api/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logoutType: "current" }),
      });
      const data = await response.json();
      if (data.success) {
        window.location.href = "/";
      } else {
        throw new Error(data.error || "Logout failed");
      }
    } catch (error) {
      console.error("Error:", error);
      showMessage(
        "An error occurred during logout. Please try again.",
        "error"
      );
    }
  };

  logoutBtn.addEventListener("click", handleLogout);

  function showMessage(message, type = "info") {
    const messageElement = document.createElement("div");
    messageElement.className = `fixed top-4 left-1/2 transform -translate-x-1/2 px-4 py-2 rounded text-white ${
      type === "error" ? "bg-red-500" : "bg-green-500"
    }`;
    messageElement.textContent = message;
    document.body.appendChild(messageElement);

    setTimeout(() => {
      messageElement.remove();
    }, 5000);
  }
});
