import { useCallback, useRef, useState } from 'react';

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function toTextContent(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  return '';
}

function normalizeMessage(message, fallbackRole = 'assistant') {
  return {
    id: message?.id ?? createId(),
    role: message?.role ?? fallbackRole,
    content: toTextContent(message?.content ?? message?.parts) || '',
    toolInvocations: message?.toolInvocations,
  };
}

function extractAssistantMessage(data) {
  if (!data) return null;

  if (typeof data === 'string') {
    return { id: createId(), role: 'assistant', content: data };
  }

  if (data.message && typeof data.message === 'object') {
    return normalizeMessage(data.message, 'assistant');
  }

  if (Array.isArray(data.messages)) {
    const lastAssistant = [...data.messages]
      .reverse()
      .find((message) => message?.role === 'assistant');
    if (lastAssistant) return normalizeMessage(lastAssistant, 'assistant');
  }

  if (typeof data.text === 'string') {
    return { id: createId(), role: 'assistant', content: data.text };
  }

  if (typeof data.content === 'string') {
    return normalizeMessage(data, 'assistant');
  }

  return null;
}

export function useChat(options = {}) {
  const { api = '/api/chat', onError } = options;
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesRef = useRef(messages); // 使用 ref 同步最新的 messages 状态

  messagesRef.current = messages;

  const handleInputChange = useCallback((event) => {
    setInput(event.target.value);
  }, []);

  const requestAssistant = useCallback(
    async (nextMessages) => {
      setIsLoading(true);
      const assistantMessageId = createId(); // 为流式消息创建唯一ID
      let accumulatedContent = ''; // 用于累积流式内容

      try {
        const response = await fetch(api, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: nextMessages }),
        });

        if (!response.ok) {
          throw new Error(`Chat request failed (${response.status})`);
        }

        const contentType = response.headers.get('content-type') || '';

        if (response.body && response.body.getReader) {
          // --- 修改开始：处理流式响应 ---
          const reader = response.body.getReader();
          const decoder = new TextDecoder(); // 创建解码器
          
          // 初始化一个临时的消息对象用于显示流式内容
          setMessages(currentMessages => [
            ...currentMessages,
            { id: assistantMessageId, role: 'assistant', content: '' }
          ]);

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const chunk = decoder.decode(value, { stream: true }); // 解码数据块
            accumulatedContent += chunk; // 累积内容

            // 每次接收到新内容时，更新对应ID的消息
            setMessages(currentMessages => 
              currentMessages.map(msg => 
                msg.id === assistantMessageId 
                  ? { ...msg, content: msg.content + chunk } // 直接追加新内容到现有内容
                  : msg
              )
            );
          }
          // --- 修改结束 ---

        } else {
          // 处理非流式响应 (JSON 或纯文本)
          let assistantMessage = null;
          if (contentType.includes('application/json')) {
            const data = await response.json();
            assistantMessage = extractAssistantMessage(data);
          } else {
            const text = await response.text();
            assistantMessage = extractAssistantMessage(text);
          }

          if (assistantMessage) {
            setMessages((current) => [...current, assistantMessage]);
          }
        }
      } catch (error) {
        // 发生错误时，移除临时的流式消息占位符
        setMessages(currentMessages => 
          currentMessages.filter(msg => msg.id !== assistantMessageId)
        );
        onError?.(error);
      } finally {
        setIsLoading(false);
      }
    },
    [api, onError],
  );

  const append = useCallback(
    async (message) => {
      const userMessage = normalizeMessage(
        {
          ...message,
          role: message?.role ?? 'user',
        },
        'user',
      );

      const nextMessages = [...messagesRef.current, userMessage];
      setMessages(nextMessages);
      await requestAssistant(nextMessages);
    },
    [requestAssistant],
  );

  const handleSubmit = useCallback(
    async (event) => {
      event?.preventDefault?.();
      const text = input.trim();
      if (!text || isLoading) return;

      setInput('');
      await append({ role: 'user', content: text });
    },
    [append, input, isLoading],
  );

  return {
    messages,
    input,
    handleInputChange,
    handleSubmit,
    isLoading,
    append,
    setInput,
  };
}