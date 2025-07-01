# ChatServer

一个使用 Go 编写的简单聊天服务器，支持多客户端连接和消息广播，适合作为 TCP 网络编程的入门项目。

## 🚀 功能特点

- 支持多个客户端并发连接（基于 Goroutine）
- 实现客户端之间的消息广播
- 简单易懂，纯标准库实现
- 支持客户端断线处理

## 📦 安装与构建

确保你已安装 Go 1.18 或以上版本：

```bash
git clone https://github.com/yhkor712/ChatServer.git
cd ChatServer
go build
