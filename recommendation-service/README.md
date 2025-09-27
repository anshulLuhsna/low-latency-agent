# ISP Recommendation Service

A Python FastAPI service that provides real-time recommendations for internet service provider services based on user conversations.

## 🚀 Quick Start

### Installation
```bash
cd recommendation-service
pip install -r requirements.txt
```

### Running the Service
```bash
python main.py
```

The service will run on `http://localhost:8001`

## 📡 API Endpoints

### POST `/analyze`
Analyze conversation context and generate recommendations
- **Input**: Conversation messages + optional audio data
- **Output**: Recommendation added to queue (non-blocking)
- **Usage**: Called by voice pipeline when user speaks

### GET `/recommendations`
Get the latest recommendation from the queue
- **Input**: None
- **Output**: Latest recommendation (instant retrieval)
- **Usage**: Called by voice pipeline before agent response

### GET `/status`
Get service status and queue information
- **Output**: Queue size, conversation turns, timestamp

### DELETE `/clear`
Clear all data (for testing)
- **Output**: Confirmation of data cleared

## 🎯 How It Works

1. **User speaks** → Voice pipeline calls `/analyze` with conversation context
2. **Service processes** → Analyzes context, generates recommendations (async)
3. **Recommendations queued** → Added to in-memory queue
4. **Voice pipeline polls** → Calls `/recommendations` for instant retrieval
5. **Recommendation injected** → Added to agent prompt for next turn

## 🔧 Configuration

### Recommendation Rules
The service uses hardcoded rules for ISP recommendations:
- **Slow internet** → Fiber 1G plan recommendation
- **High bill** → Basic 100 plan recommendation  
- **Reliability issues** → Premium Support package
- **Business needs** → Business Pro package
- **Moving** → Relocation services

### Processing Settings
- **Context threshold**: Minimum 2 conversation turns
- **Processing delay**: 300ms (simulated)
- **Queue system**: FIFO (First In, First Out)

## 🧪 Testing

### Test the service:
```bash
# Check status
curl http://localhost:8001/status

# Analyze conversation
curl -X POST http://localhost:8001/analyze \
  -H "Content-Type: application/json" \
  -d '{"messages": [{"role": "user", "content": "My internet is so slow", "timestamp": 1234567890}]}'

# Get recommendations
curl http://localhost:8001/recommendations
```

## 🔗 Integration

This service integrates with the Next.js voice agent:
- **Non-blocking**: Recommendations processed in background
- **Queue-based**: Instant retrieval via simple GET request
- **CORS enabled**: Ready for Next.js integration
- **Async processing**: No impact on voice pipeline performance
