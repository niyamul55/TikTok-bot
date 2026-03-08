const express = require('express');
const axios = require('axios');
const cors = require('cors');
const WebSocket = require('ws');
const rateLimit = require('express-rate-limit');

const app = express();
app.use(cors());
app.use(express.json());

// Rate limiting
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 100 });
app.use('/api/', limiter);

const PORT = process.env.PORT || 3000;

// TikTok API endpoints + proxies
const TIKTOK_APIS = [
    'https://m.tiktok.com/aweme/v1/commit/item/digg/',
    'https://www.tiktok.com/api/like/video/',
    'https://thunder-api.tiktokv.com/media/api/like/'
];

const PROXIES = [
    'http://proxy1.example.com:8080',
    'http://proxy2.example.com:8080'
    // Add real proxies
];

// Extract video ID from any TikTok URL
function extractVideoId(url) {
    const patterns = [
        /\/video\/(\d+)/,
        /\/status\/(\d+)/,
        /vm\.tiktok\.com\/([A-Za-z0-9]+)/
    ];
    for (let pattern of patterns) {
        const match = url.match(pattern);
        if (match) return match[1];
    }
    return null;
}

// Send batch likes
async function sendLikes(videoId, quantity, proxy = null) {
    const results = [];
    
    for (let i = 0; i < quantity; i += 25) {
        const batch = Math.min(25, quantity - i);
        const api = TIKTOK_APIS[Math.floor(Math.random() * TIKTOK_APIS.length)];
        
        try {
            const config = {
                method: 'POST',
                url: api,
                headers: {
                    'User-Agent': 'com.ss.android.ugc.trill/36.5.0 (Linux; U; Android 13)',
                    'Content-Type': 'application/json',
                    'X-Tt-Params': Buffer.from(JSON.stringify({
                        aid: 1988,
                        app_name: 'trill'
                    })).toString('base64')
                },
                data: {
                    item_id: videoId,
                    type: 1,
                    count: batch,
                    source: 'like_panel'
                },
                proxy: proxy ? { protocol: 'http', host: proxy.host, port: proxy.port } : undefined,
                timeout: 10000
            };
            
            const response = await axios(config);
            results.push({ success: true, batch, likes_sent: i + batch });
        } catch (error) {
            results.push({ success: false, error: error.message, likes_sent: i });
        }
        
        await new Promise(r => setTimeout(r, 1500));
    }
    
    return results;
}

// API Endpoints
app.post('/api/like', async (req, res) => {
    const { video_url, quantity = 100, cookies = '' } = req.body;
    
    const videoId = extractVideoId(video_url);
    if (!videoId) {
       return res.status(400).json({ error: 'Invalid TikTok URL' });
    }
    
    res.json({ 
        status: 'started', 
        video_id: videoId, 
        total: quantity,
        id: Date.now() 
    });
    
    // Process likes in background
    const results = await sendLikes(videoId, quantity);
    
    // WebSocket broadcast results
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({
                event: 'likes_complete',
                video_id: videoId,
                results
            }));
        }
    });
});

// Live status WebSocket
const wss = new WebSocket.Server({ port: 9090, host: '0.0.0.0' });

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ event: 'connected' }));
});

// Express server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 TikTok API running on port ${PORT}`);
  console.log(`📡 WebSocket on port 9090`);
});
