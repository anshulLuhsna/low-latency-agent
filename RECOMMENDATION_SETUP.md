# 🚀 Recommendation Service Setup Guide

## 📋 **Overview**
This guide will help you set up the recommendation service that provides real-time ISP recommendations without impacting voice pipeline performance.

## 🏗️ **Architecture**
- **Python FastAPI Service**: Processes conversations and generates recommendations
- **Queue-Based System**: Instant retrieval via simple GET requests
- **Non-Blocking Integration**: Zero impact on voice pipeline performance

## 🛠️ **Setup Instructions**

### **Step 1: Install Python Dependencies**
```bash
cd recommendation-service
pip install -r requirements.txt
```

### **Step 2: Start the Recommendation Service**
```bash
# Option 1: Use the startup script
./start-recommendation-service.sh

# Option 2: Manual start
cd recommendation-service
python main.py
```

The service will run on `http://localhost:8001`

### **Step 3: Start the Next.js App**
```bash
# In a separate terminal
npm run dev
```

The Next.js app will run on `http://localhost:3000`

## 🧪 **Testing the Integration**

### **Test the Recommendation Service**
```bash
# Check service status
curl http://localhost:8001/status

# Test conversation analysis
curl -X POST http://localhost:8001/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "messages": [
      {"role": "user", "content": "My internet is so slow", "timestamp": 1234567890},
      {"role": "assistant", "content": "I understand your concern about slow internet", "timestamp": 1234567891}
    ]
  }'

# Get recommendations
curl http://localhost:8001/recommendations
```

### **Test the Voice Agent**
1. Open `http://localhost:3000`
2. Authenticate with Deepgram
3. Connect to the agent
4. Say: "My internet is really slow and I'm frustrated"
5. Wait for the agent to respond
6. Check the console logs for recommendation activity

## 🔍 **How It Works**

### **1. User Speaks**
- Audio goes to main pipeline (STT → LLM → TTS)
- Conversation context sent to recommendation service (async)

### **2. Recommendation Processing**
- Service analyzes conversation context
- Generates ISP recommendations based on hardcoded rules
- Adds recommendations to queue (non-blocking)

### **3. Agent Response**
- Voice pipeline checks for recommendations (instant GET)
- Recommendations injected into agent prompt
- Agent responds with enhanced context

## 📊 **Monitoring**

### **Check Service Status**
```bash
curl http://localhost:8001/status
```

### **View Logs**
- **Recommendation Service**: Check terminal running Python service
- **Next.js App**: Check browser console for recommendation logs

### **Test Scenarios**
Try these conversation starters:
- "My internet is so slow"
- "My bill is too expensive"
- "I'm having reliability issues"
- "I need this for my business"
- "I'm moving to a new address"

## 🔧 **Configuration**

### **Modify Recommendation Rules**
Edit `recommendation-service/main.py`:
```python
ISP_RECOMMENDATION_RULES = {
    "slow internet": {
        "recommendation": "Your custom recommendation here",
        "confidence": 0.9,
        "keywords": ["slow", "lag", "buffering"]
    }
}
```

### **Adjust Processing Settings**
- **Context threshold**: Minimum conversation turns
- **Processing delay**: Simulated API response time
- **Queue behavior**: FIFO or priority-based

## 🐛 **Troubleshooting**

### **Service Not Starting**
- Check if port 8001 is available
- Verify Python dependencies are installed
- Check for Python version compatibility

### **No Recommendations**
- Verify service is running on port 8001
- Check browser console for errors
- Test with curl commands above

### **CORS Issues**
- Ensure CORS is configured in Python service
- Check if Next.js app is running on localhost:3000

## 🎯 **Expected Behavior**

### **Successful Integration**
- User speaks about internet issues
- Agent responds naturally
- Recommendations appear in agent's next response
- No visible latency or interruption

### **Console Logs**
Look for these log messages:
- `🔍 RECOMMENDATION: Analysis completed`
- `💡 RECOMMENDATION: Retrieved recommendation`
- `Recommendation injected into agent prompt`

## 🚀 **Next Steps**

1. **Test the basic flow** with the provided scenarios
2. **Customize recommendation rules** for your use case
3. **Add more sophisticated analysis** (sentiment, intent detection)
4. **Scale the service** with database storage
5. **Add more recommendation types** beyond ISP services

The recommendation service is now ready to provide intelligent, context-aware suggestions without impacting your voice agent's performance!
