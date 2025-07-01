function loadRooms() {
    fetch("/rooms")
        .then(response => response.json())
        .then(data => {
            let listContainer = document.getElementById("roomList");
            listContainer.innerHTML = "";
            for (let room in data) {
                let div = document.createElement("div");
                div.className = "admin-item";
                div.innerHTML = `<span>${room}</span> <button onclick="deleteRoom('${room}')">🗑 删除</button>`;
                listContainer.appendChild(div);
            }
        });
}

function deleteRoom(room) {
    fetch(`/delete_room?room=${room}`, { method: "GET" })
        .then(() => {
            alert("聊天室已删除");
            loadRooms();
        });
}

function loadFiles() {
    fetch("/admin/files")
        .then(response => response.json())
        .then(files => {
            let fileContainer = document.getElementById("fileList");
            fileContainer.innerHTML = "";
            files.forEach(file => {
                let div = document.createElement("div");
                div.className = "admin-item";
                div.innerHTML = `<a href="/uploads/${file}" target="_blank">${file}</a> <button onclick="deleteFile('${file}')">🗑 删除</button>`;
                fileContainer.appendChild(div);
            });
        });
}

function deleteFile(file) {
    fetch(`/admin/delete_file?file=${file}`, { method: "GET" })
        .then(() => {
            alert("文件已删除");
            loadFiles();
        });
}

document.addEventListener("DOMContentLoaded", function () {
    loadRooms();
    loadFiles();
});
