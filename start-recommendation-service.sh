#!/bin/bash

# Start the Python recommendation service
echo "🚀 Starting Recommendation Service..."
cd recommendation-service
python main.py &
RECOMMENDATION_PID=$!

echo "✅ Recommendation Service started on port 8001 (PID: $RECOMMENDATION_PID)"
echo "📡 API endpoints available at:"
echo "   - POST http://localhost:8001/analyze"
echo "   - GET  http://localhost:8001/recommendations"
echo "   - GET  http://localhost:8001/status"
echo "   - DELETE http://localhost:8001/clear"

# Function to cleanup on exit
cleanup() {
    echo "🛑 Stopping Recommendation Service..."
    kill $RECOMMENDATION_PID 2>/dev/null
    echo "✅ Recommendation Service stopped"
    exit 0
}

# Trap signals for cleanup
trap cleanup SIGINT SIGTERM

# Wait for the process
wait $RECOMMENDATION_PID
