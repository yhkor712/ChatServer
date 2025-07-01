package main

import (
	"encoding/json"
	"fmt"
	"github.com/gorilla/websocket"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"sync"
)

type Message struct {
	Username string `json:"username"`
	Room     string `json:"room"`
	Text     string `json:"text"`
	File     string `json:"file,omitempty"`
	FileName string `json:"fileName,omitempty"` // 新增字段：存储原始文件名
}

var (
	clients     = make(map[*websocket.Conn]string) // 连接的客户端
	broadcast   = make(chan Message)
	upgrader    = websocket.Upgrader{CheckOrigin: func(r *http.Request) bool { return true }}
	chatHistory = make(map[string][]Message) // 聊天记录
	rooms       = make(map[string]bool)      // 存储聊天室
	mu          sync.Mutex
)

// **加载聊天室列表**
func loadRooms() {
	file, err := os.Open("rooms.json")
	if err != nil {
		fmt.Println("无聊天室记录")
		return
	}
	defer file.Close()
	json.NewDecoder(file).Decode(&rooms)
}

// **保存聊天室列表**
func saveRooms() {
	file, _ := os.Create("rooms.json")
	defer file.Close()
	json.NewEncoder(file).Encode(rooms)
}

// **加载聊天记录**
func loadChatHistory() {
	file, err := os.Open("chat_history.json")
	if err != nil {
		fmt.Println("无历史聊天记录")
		return
	}
	defer file.Close()
	json.NewDecoder(file).Decode(&chatHistory)
}

// **保存聊天记录**
func saveChatHistory() {
	file, _ := os.Create("chat_history.json")
	defer file.Close()
	json.NewEncoder(file).Encode(chatHistory)
}

// **处理 WebSocket 连接**
func handleConnections(w http.ResponseWriter, r *http.Request) {
	room := r.URL.Query().Get("room")
	if room == "" {
		room = "default"
	}

	mu.Lock()
	if _, exists := rooms[room]; !exists {
		rooms[room] = true
		saveRooms()
	}
	mu.Unlock()

	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("WebSocket 连接失败:", err)
		return
	}
	defer ws.Close()

	mu.Lock()
	clients[ws] = room
	mu.Unlock()

	// **发送历史聊天记录**
	mu.Lock()
	if history, ok := chatHistory[room]; ok {
		for _, msg := range history {
			ws.WriteJSON(msg)
		}
	}
	mu.Unlock()

	for {
		var msg Message
		err := ws.ReadJSON(&msg)
		if err != nil {
			mu.Lock()
			delete(clients, ws)
			mu.Unlock()
			break
		}

		mu.Lock()
		chatHistory[msg.Room] = append(chatHistory[msg.Room], msg)
		saveChatHistory()
		mu.Unlock()

		broadcast <- msg
	}
}

// **处理消息广播**
func handleMessages() {
	for msg := range broadcast {
		mu.Lock()
		for client, room := range clients {
			if room == msg.Room {
				err := client.WriteJSON(msg)
				if err != nil {
					client.Close()
					delete(clients, client)
				}
			}
		}
		mu.Unlock()
	}
}

// **获取聊天室列表**
func getRooms(w http.ResponseWriter, r *http.Request) {
	mu.Lock()
	defer mu.Unlock()
	json.NewEncoder(w).Encode(rooms)
}

// **删除聊天室**
func deleteRoom(w http.ResponseWriter, r *http.Request) {
	room := r.URL.Query().Get("room")
	mu.Lock()
	defer mu.Unlock()

	delete(rooms, room)
	delete(chatHistory, room)
	saveRooms()
	saveChatHistory()

	w.Write([]byte("聊天室已删除"))
}

// **检查文件是否已存在，并生成唯一文件名**
func getUniqueFileName(dir, fileName string) string {
	filePath := filepath.Join(dir, fileName)
	if _, err := os.Stat(filePath); os.IsNotExist(err) {
		return fileName // 文件不存在，直接使用原始名称
	}

	// **如果文件存在，添加数字后缀**
	baseName := fileName[:len(fileName)-len(filepath.Ext(fileName))]
	ext := filepath.Ext(fileName)
	count := 1

	for {
		newFileName := fmt.Sprintf("%s_%d%s", baseName, count, ext)
		newFilePath := filepath.Join(dir, newFileName)
		if _, err := os.Stat(newFilePath); os.IsNotExist(err) {
			return newFileName
		}
		count++
	}
}

// **处理文件上传**
func handleFileUpload(w http.ResponseWriter, r *http.Request) {
	err := r.ParseMultipartForm(10 << 20) // 限制 10MB
	if err != nil {
		http.Error(w, "文件太大", http.StatusBadRequest)
		return
	}

	file, handler, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "无法获取文件", http.StatusBadRequest)
		return
	}
	defer file.Close()

	uploadPath := "uploads/"
	if _, err := os.Stat(uploadPath); os.IsNotExist(err) {
		os.Mkdir(uploadPath, os.ModePerm)
	}

	// **获取一个不重复的文件名**
	newFileName := getUniqueFileName(uploadPath, handler.Filename)
	filePath := filepath.Join(uploadPath, newFileName)

	dst, err := os.Create(filePath)
	if err != nil {
		http.Error(w, "无法保存文件", http.StatusInternalServerError)
		return
	}
	defer dst.Close()

	_, err = io.Copy(dst, file)
	if err != nil {
		http.Error(w, "文件保存失败", http.StatusInternalServerError)
		return
	}

	fileURL := "/uploads/" + newFileName
	msg := Message{
		Username: "系统",
		Text:     "上传了文件:",
		File:     fileURL,
		FileName: handler.Filename, // **存储原始文件名**
		Room:     r.FormValue("room"),
	}

	mu.Lock()
	chatHistory[msg.Room] = append(chatHistory[msg.Room], msg)
	saveChatHistory()
	mu.Unlock()

	broadcast <- msg

	w.Write([]byte(fileURL))
}

// **获取文件列表**
func getFiles(w http.ResponseWriter, r *http.Request) {
	files, err := os.ReadDir("uploads")
	if err != nil {
		http.Error(w, "无法读取文件列表", http.StatusInternalServerError)
		return
	}

	var fileList []string
	for _, file := range files {
		fileList = append(fileList, file.Name())
	}

	json.NewEncoder(w).Encode(fileList)
}

// **删除文件**
func deleteFile(w http.ResponseWriter, r *http.Request) {
	fileName := r.URL.Query().Get("file")
	filePath := filepath.Join("uploads", fileName)

	if err := os.Remove(filePath); err != nil {
		http.Error(w, "删除文件失败", http.StatusInternalServerError)
		return
	}

	w.Write([]byte("文件已删除"))
}

// **服务器启动时加载数据**
func main() {
	loadRooms()
	loadChatHistory()

	http.Handle("/", http.FileServer(http.Dir("static")))
	http.HandleFunc("/ws", handleConnections)
	http.HandleFunc("/rooms", getRooms)
	http.HandleFunc("/delete_room", deleteRoom)
	http.HandleFunc("/upload", handleFileUpload)
	http.HandleFunc("/admin/files", getFiles)
	http.HandleFunc("/admin/delete_file", deleteFile)
	http.Handle("/uploads/", http.StripPrefix("/uploads/", http.FileServer(http.Dir("uploads"))))

	go handleMessages()

	fmt.Println("服务器启动，端口: 8080")
	log.Fatal(http.ListenAndServe(":8080", nil))
}
