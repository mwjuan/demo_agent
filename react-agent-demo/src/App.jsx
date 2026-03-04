import { useChat } from './useChat';
import './App.css';
import { marked } from 'marked';
import { useEffect, useRef } from 'react';

function App() {
  const { messages, input, handleInputChange, handleSubmit, isLoading } = useChat({
    api: '/api/chat', 
    onError: (e) => console.error('发生错误:', e),
  });

  // 创建一个ref来引用messages-list容器
  const messagesListRef = useRef(null);

  // 滚动到底部的函数
  const scrollToBottom = () => {
    const listElement = messagesListRef.current;
    if (listElement) {
      listElement.scrollTop = listElement.scrollHeight;
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollToBottom();
    }, 0);

    return () => clearTimeout(timer); // 清理定时器
  }, [messages]); // 依赖项是messages数组

  return (
    <div className="chat-container">
      <header>
        <h1>🤖 千问 AI Agent 助手</h1>
      </header>

      {/* 将ref放在messages-list容器上 */}
      <div ref={messagesListRef} className="messages-list">
        {messages.length === 0 && (
          <div className="empty-state">你好！我是你的智能代理，有什么可以帮你？</div>
        )}
        
        {messages.map((m) => (
          <div key={m.id} className={`message ${m.role}`}>
            <strong>{m.role === 'user' ? '👤 你' : '🤖 Agent'}:</strong>
            
            {/* 使用 marked 解析 Markdown 并渲染为 HTML */}
            <div 
              className="content formatted-content" 
              dangerouslySetInnerHTML={{ __html: marked(m.content) }} 
            />

            {m.toolInvocations?.map((toolInvocation) => {
              const { toolName, toolCallId, state } = toolInvocation;
              if (state === 'call') {
                return (
                  <div key={toolCallId} className="tool-call">
                    🛠️ 正在调用工具: <code>{toolName}</code> ...
                  </div>
                );
              } else if (state === 'result') {
                return (
                  <div key={toolCallId} className="tool-result">
                    ✅ 工具 <code>{toolName}</code> 返回结果: <pre>{JSON.stringify(toolInvocation.result, null, 2)}</pre>
                  </div>
                );
              }
            })}
          </div>
        ))}
        {isLoading && <div className="loading">Agent 正在思考...</div>}
        {/* 一个透明的、不可见的div，用于精确控制滚动位置 */}
        <div style={{ float: 'left', clear: 'both', visibility: 'hidden' }}></div>
      </div>

      <form onSubmit={handleSubmit} className="input-form">
        <input
          value={input}
          onChange={handleInputChange}
          placeholder="输入指令..."
          disabled={isLoading}
          className="chat-input"
        />
        <button type="submit" disabled={isLoading} className="send-btn">
          发送
        </button>
      </form>
    </div>
  );
}

export default App;