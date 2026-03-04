// server.js
require('dotenv').config();
const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');
const OpenAI = require("openai");

const openai = new OpenAI(
    {
        apiKey: process.env.DASHSCOPE_API_KEY,
        baseURL: process.env.BASE_URL
    }
);

const app = new Koa();
const router = new Router();

// 中间件：解析 JSON 请求体
app.use(bodyParser());

// 路由：处理聊天请求
router.post('/api/chat', async (ctx) => {
    const { messages } = ctx.request.body;

    if (!messages || !Array.isArray(messages)) {
        ctx.status = 400;
        ctx.body = { error: 'Invalid messages format' };
        return;
    }

    try {
        const completion = await openai.chat.completions.create({
            model: "qwen3.5-plus", // 此处以qwen-plus为例，可按需更换模型名称。模型列表：https://help.aliyun.com/zh/model-studio/getting-started/models
            messages: [
                { "role": "system", "content": "You are a helpful assistant." },
                ...messages
            ],
            stream: true,
            stream_options: { include_usage: true }
        });

        // 2. 设置响应头
        ctx.set('Content-Type', 'text/plain; charset=utf-8');
        // 禁用缓存，确保流式实时传输
        ctx.set('Cache-Control', 'no-cache');
        ctx.set('Connection', 'keep-alive');
        ctx.set('X-Accel-Buffering', 'no'); // 禁用Nginx缓冲

        // 3. 立即发送响应头
        ctx.status = 200;
        ctx.respond = false; // 防止Koa自动处理响应

        // 4. 处理流式响应
        for await (const chunk of completion) {
            if (chunk.choices && chunk.choices.length > 0) {
                const content = chunk.choices[0]?.delta?.content || "";
                if (content) {
                    process.stdout.write(content);
                    ctx.res.write(content);
                    // 刷新响应以确保数据立即发送
                    await new Promise(resolve => ctx.res.flush?.(resolve) || resolve());
                }
            }
        }

        // 5. 结束响应
        ctx.res.end();
    } catch (error) {
        console.error('AI Agent Error:', error);
        ctx.status = 500;
        ctx.body = { error: 'Internal Server Error', message: error.message };
    }
});

app.use(router.routes());
app.use(router.allowedMethods());

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`🚀 Koa AI Agent Server running on http://localhost:${PORT}`);
});
