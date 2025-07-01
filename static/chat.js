let room = localStorage.getItem("chatRoom") || "default";
let username = localStorage.getItem("chatUsername") || "匿名";
let ws;
let isUserScrolling = false; // 是否用户正在滚动

function connectWebSocket() {
    if (ws) {
        ws.close();
    }
    ws = new WebSocket(`ws://${window.location.host}/ws?room=${room}`);

    ws.onopen = function () {
        document.getElementById("roomName").textContent = room;
        document.getElementById("displayUsername").textContent = username;
    };

    ws.onmessage = function (event) {
        let msg = JSON.parse(event.data);
        let chat = document.getElementById("chat");

        let messageContainer = document.createElement("div");
        messageContainer.className = "message-container";

        // **用户名（独立一行，显示昵称）**
        let usernameSpan = document.createElement("div");
        usernameSpan.className = "username";
        usernameSpan.textContent = msg.username || "匿名";

        // **消息内容（可点击复制）**
        let messageDiv = document.createElement("div");
        messageDiv.className = "copy-text";
        messageDiv.textContent = msg.text;
        messageDiv.onclick = function () {
            copyToClipboard(msg.text, messageDiv);
        };

        messageContainer.appendChild(usernameSpan);
        messageContainer.appendChild(messageDiv);

        // **如果是文件消息，创建可下载链接**
        if (msg.file) {
            let fileLink = document.createElement("a");
            fileLink.href = msg.file;
            fileLink.target = "_blank";
            fileLink.download = msg.fileName || "下载文件";
            fileLink.textContent = ` 📎 ${msg.fileName || "点击下载"}`;

            // 防止点击直接打开
            fileLink.addEventListener("click", function (event) {
                event.preventDefault();
                downloadFile(msg.file);
            });

            messageContainer.appendChild(fileLink);
        }

        chat.appendChild(messageContainer);

        // **如果用户未手动滚动，则自动滚动到底部**
        if (!isUserScrolling) {
            scrollToBottom();
        }
    };
}

// **检测用户是否正在滚动**
document.getElementById("chat-container").addEventListener("scroll", function () {
    let chatContainer = document.getElementById("chat-container");
    isUserScrolling = !(chatContainer.scrollHeight - chatContainer.scrollTop <= chatContainer.clientHeight + 10);
});

// **滚动到底部**
function scrollToBottom() {
    let chatContainer = document.getElementById("chat-container");
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

// **下载文件**
function downloadFile(url) {
    const a = document.createElement("a");
    a.href = url;
    a.download = url.split("/").pop();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

// **复制文本到剪贴板**
function copyToClipboard(content, element) {
    if (!content) return;

    if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(content).then(() => {
            showCopyNotification();
        }).catch(err => {
            console.error("Clipboard API 失败，使用回退方案:", err);
            fallbackCopyText(content);
        });
    } else {
        fallbackCopyText(content);
    }
}

// **旧版浏览器的复制方案**
function fallbackCopyText(content) {
    const tempInput = document.createElement("textarea");
    tempInput.value = content;
    document.body.appendChild(tempInput);
    tempInput.select();

    try {
        document.execCommand("copy");
        showCopyNotification();
    } catch (err) {
        console.error("document.execCommand 复制失败:", err);
    }

    document.body.removeChild(tempInput);
}

// **显示复制成功的通知**
function showCopyNotification() {
    let copyNotification = document.getElementById("copyNotification");
    copyNotification.style.display = "block";
    setTimeout(() => {
        copyNotification.style.display = "none";
    }, 500);
}

// **监听回车事件**
function handleKeyPress(event) {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
}

// **发送消息**
function sendMessage() {
    let input = document.getElementById("message");
    let text = input.value.trim();

    if (text === "") return;

    let message = {
        username: username,
        room: room,
        text: text
    };

    ws.send(JSON.stringify(message));
    input.value = "";
    input.style.height = "40px";
}

// **修改用户名**
function saveUsername() {
    let newUsername = document.getElementById("username").value.trim();
    if (newUsername) {
        localStorage.setItem("chatUsername", newUsername);
        username = newUsername;
        document.getElementById("displayUsername").textContent = newUsername;
        alert("用户名已修改：" + newUsername);
    }
}

// **获取聊天室列表**
function updateRoomList() {
    fetch("/rooms")
        .then(response => response.json())
        .then(data => {
            let listContainer = document.getElementById("roomList");
            listContainer.innerHTML = "";
            for (let r in data) {
                let btn = document.createElement("button");
                btn.textContent = r;
                btn.onclick = function () {
                    switchRoom(r);
                };
                listContainer.appendChild(btn);
            }
        });
}

// **切换聊天室**
function switchRoom(newRoom) {
    localStorage.setItem("chatRoom", newRoom);
    room = newRoom;
    connectWebSocket();
    document.getElementById("roomName").textContent = newRoom;
    document.getElementById("chat").innerHTML = "";
}

// **创建聊天室**
function createRoom() {
    let newRoom = document.getElementById("newRoom").value.trim();
    if (newRoom) {
        localStorage.setItem("chatRoom", newRoom);
        room = newRoom;
        connectWebSocket();
        updateRoomList();
        document.getElementById("roomName").textContent = newRoom;
        document.getElementById("chat").innerHTML = "";
    }
}

// **上传文件**
function uploadFile() {
    let fileInput = document.getElementById("fileInput");
    let file = fileInput.files[0];

    if (!file) {
        alert("请选择文件");
        return;
    }

    let formData = new FormData();
    formData.append("file", file);
    formData.append("room", room);

    fetch("/upload", { method: "POST", body: formData })
        .then(response => response.text())
        .then((fileURL) => {
            sendFileMessage(file.name, fileURL);
        })
        .catch(error => console.error("文件上传失败:", error));
}

// **上传文件后通知聊天室**
function sendFileMessage(fileName, fileURL) {
    let message = {
        username: "系统",
        room: room,
        text: `📁 ${fileName} 上传成功`,
        file: fileURL,
        fileName: fileName
    };

    ws.send(JSON.stringify(message));
}

// **自动调整输入框高度（仿 ChatGPT）**
function adjustHeight(element) {
    element.style.height = "auto";
    element.style.height = (element.scrollHeight) + "px";
}

// **页面加载**
document.addEventListener("DOMContentLoaded", function () {
    connectWebSocket();
    updateRoomList();
    setTimeout(scrollToBottom, 500); // 延迟滚动，确保 DOM 加载完成
});
