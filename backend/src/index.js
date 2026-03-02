// server.js
require('dotenv').config();
const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');
const https = require('https');
const net = require('net');
const tls = require('tls');
const { Readable } = require('stream');
const { createOpenAI } = require('@ai-sdk/openai');
const { streamText, tool } = require('ai');
const { z } = require('zod');

class HttpConnectProxyAgent extends https.Agent {
    constructor(proxyUrl) {
        super({ keepAlive: true });
        const proxy = new URL(proxyUrl);
        if (proxy.protocol !== 'http:') {
            throw new Error('Only http:// proxy is supported for CONNECT tunneling');
        }

        this.proxyHost = proxy.hostname;
        this.proxyPort = Number(proxy.port || 80);
        this.proxyAuthHeader = proxy.username
            ? `Basic ${Buffer.from(
                `${decodeURIComponent(proxy.username)}:${decodeURIComponent(proxy.password)}`
            ).toString('base64')}`
            : null;
    }

    createConnection(options, callback) {
        const targetHost = options.host;
        const targetPort = options.port || 443;
        const socket = net.connect(this.proxyPort, this.proxyHost);

        socket.once('error', callback);
        socket.once('connect', () => {
            let connectRequest =
                `CONNECT ${targetHost}:${targetPort} HTTP/1.1\r\n` +
                `Host: ${targetHost}:${targetPort}\r\n` +
                'Proxy-Connection: Keep-Alive\r\n';

            if (this.proxyAuthHeader) {
                connectRequest += `Proxy-Authorization: ${this.proxyAuthHeader}\r\n`;
            }
            connectRequest += '\r\n';
            socket.write(connectRequest);
        });

        let responseBuffer = '';
        const onProxyResponse = (chunk) => {
            responseBuffer += chunk.toString('latin1');
            if (!responseBuffer.includes('\r\n\r\n')) {
                return;
            }

            socket.removeListener('data', onProxyResponse);
            const statusLine = responseBuffer.split('\r\n')[0] || '';
            const statusCode = Number((statusLine.split(' ')[1] || 0));
            if (statusCode !== 200) {
                socket.destroy();
                callback(new Error(`Proxy CONNECT failed: ${statusLine}`));
                return;
            }

            const tlsSocket = tls.connect({
                socket,
                servername: options.servername || targetHost,
            });
            callback(null, tlsSocket);
        };

        socket.on('data', onProxyResponse);
    }
}

function createProxyFetch(proxyUrl) {
    const agent = new HttpConnectProxyAgent(proxyUrl);
    const requestTimeoutMs = Number(process.env.OPENAI_HTTP_TIMEOUT_MS || 30000);

    return async function proxyFetch(input, init = {}) {
        const req = new Request(input, init);
        const url = new URL(req.url);

        if (url.protocol !== 'https:') {
            return fetch(req);
        }

        const headers = Object.fromEntries(req.headers.entries());
        const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
        const bodyBuffer = hasBody ? Buffer.from(await req.arrayBuffer()) : null;
        if (bodyBuffer && !headers['content-length']) {
            headers['content-length'] = String(bodyBuffer.length);
        }

        return new Promise((resolve, reject) => {
            const requestOptions = {
                protocol: url.protocol,
                hostname: url.hostname,
                port: Number(url.port || 443),
                path: `${url.pathname}${url.search}`,
                method: req.method,
                headers,
                agent,
                timeout: requestTimeoutMs,
            };

            const proxyReq = https.request(requestOptions, (res) => {
                resolve(
                    new Response(Readable.toWeb(res), {
                        status: res.statusCode || 500,
                        statusText: res.statusMessage || '',
                        headers: res.headers,
                    })
                );
            });

            proxyReq.once('timeout', () => {
                proxyReq.destroy(new Error(`Request timeout after ${requestTimeoutMs}ms`));
            });
            proxyReq.once('error', reject);

            if (req.signal) {
                req.signal.addEventListener('abort', () => {
                    proxyReq.destroy(req.signal.reason || new Error('Request aborted'));
                });
            }

            if (bodyBuffer) {
                proxyReq.write(bodyBuffer);
            }
            proxyReq.end();
        });
    };
}

const proxyUrl = process.env.OPENAI_PROXY || process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
const baseURL = process.env.OPENAI_BASE_URL;

const openai = createOpenAI({
    apiKey: process.env.OPENAI_API_KEY,
    ...(baseURL ? { baseURL } : {}),
    ...(proxyUrl ? { fetch: createProxyFetch(proxyUrl) } : {}),
});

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
        // 1. 创建流式文本生成任务
        const result = streamText({
            model: openai('gpt-4o'), // 或者 'gpt-3.5-turbo'
            messages,
            tools: {
                getWeather: tool({
                    description: '获取当前某个城市的天气情况',
                    inputSchema: z.object({
                        city: z.string().describe('城市名称，例如 "Beijing"'),
                    }),
                    execute: async ({ city }) => {
                        console.log(`[Tool] 正在查询 ${city} 的天气...`);
                        // 模拟异步延迟
                        await new Promise(resolve => setTimeout(resolve, 1000));
                        return {
                            city,
                            temperature: Math.floor(Math.random() * 30) + 10,
                            condition: ['晴', '雨', '多云', '雪'][Math.floor(Math.random() * 4)],
                            humidity: Math.floor(Math.random() * 100),
                        };
                    },
                }),
                calculate: tool({
                    description: '执行数学计算',
                    inputSchema: z.object({
                        expression: z.string().describe('数学表达式，例如 "2 + 2 * 5"'),
                    }),
                    execute: async ({ expression }) => {
                        console.log(`[Tool] 正在计算: ${expression}`);
                        try {
                            // 简单安全计算模拟 (生产环境请用 mathjs)
                            // 注意：Function 构造函数在某些严格 CSP 策略下可能被禁止
                            const sanitized = expression.replace(/[^0-9+\-*/().\s]/g, '');
                            const result = Function('"use strict";return (' + sanitized + ')')();
                            return { result };
                        } catch (e) {
                            return { error: '无效的计算表达式' };
                        }
                    },
                }),
            },
        });

        // 2. 设置响应头
        ctx.set('Content-Type', 'text/plain; charset=utf-8');
        // 禁用缓存，确保流式实时传输
        ctx.set('Cache-Control', 'no-cache');
        ctx.set('Connection', 'keep-alive');

        // 3. 获取数据流并管道到 Koa 响应

        let fullResponse = '';
        process.stdout.write('\nAI助手: ');

        for await (const delta of result.textStream) {
            fullResponse += delta;
            process.stdout.write(delta);
        }
        process.stdout.write('\n\n');

        // Koa 可以直接接受 Stream 作为 body
        // 注意：需要确保 Node.js 版本支持 Web Streams API (Node 18+)
        ctx.body = fullResponse;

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
    console.log(
        `[OpenAI] baseURL=${baseURL || 'https://api.openai.com/v1'}, proxy=${proxyUrl ? proxyUrl : 'disabled'}`
    );
});
