// src/App.tsx
import { useChat } from './useChat';
import './App.css';

function App() {
  // useChat 自动处理消息列表、加载状态和提交逻辑
  const { messages, input, handleInputChange, handleSubmit, isLoading } = useChat({
    api: '/api/chat', 
    onError: (e) => console.error('发生错误:', e),
  });

  return (
    <div className="chat-container">
      <header>
        <h1>🤖 React AI Agent 助手</h1>
        <p>试着问我："北京天气怎么样？" 或 "计算 123 * 45"</p>
      </header>

      <div className="messages-list">
        {messages.length === 0 && (
          <div className="empty-state">你好！我是你的智能代理，有什么可以帮你？</div>
        )}
        
        {messages.map((m) => (
          <div key={m.id} className={`message ${m.role}`}>
            <strong>{m.role === 'user' ? '👤 你' : '🤖 Agent'}:</strong>
            
            {/* 显示普通文本 */}
            <div className="content">{m.content}</div>

            {/* 显示工具调用过程 (可选优化体验) */}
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
