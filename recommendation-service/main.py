from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import asyncio
import json
import time
from datetime import datetime
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="ISP Recommendation Service", version="1.0.0")

# CORS middleware for Next.js integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory recommendation queue
recommendation_queue = []
conversation_history = []

class AudioData(BaseModel):
    audio_base64: str
    timestamp: float
    user_id: Optional[str] = None

class ConversationMessage(BaseModel):
    role: str
    content: str
    timestamp: float

class ConversationContext(BaseModel):
    messages: List[ConversationMessage]
    audio_data: Optional[AudioData] = None

class Recommendation(BaseModel):
    id: str
    recommendation: str
    confidence: float
    context_used: List[str]
    timestamp: float

# Hardcoded ISP recommendation rules with Anshul's specific plan info
ISP_RECOMMENDATION_RULES = {
    "slow internet": {
        "recommendation": "Based on your concerns about slow internet, I recommend our Fiber 1G plan which offers speeds up to 1000 Mbps. I can see you're currently on our Basic 50 plan (Account: ANSHUL-2024-001, Router: Netgear Nighthawk AX12, Location: San Francisco). The upgrade would give you 20x faster speeds and includes our premium WiFi 6 router upgrade at no extra cost.",
        "confidence": 0.9,
        "keywords": ["slow", "lag", "buffering", "speed", "internet"]
    },
    "high bill": {
        "recommendation": "For cost optimization, I suggest our Basic 100 plan which provides reliable internet at a lower cost. I notice you're currently paying $89/month for Basic 50 - the Basic 100 plan is only $69/month and includes our Smart WiFi router (Account: ANSHUL-2024-001).",
        "confidence": 0.8,
        "keywords": ["expensive", "cost", "bill", "price", "money"]
    },
    "reliability issues": {
        "recommendation": "For better reliability, I recommend our Premium Support package with 24/7 technical assistance. I can see your current setup (Router: Netgear Nighthawk AX12, Account: ANSHUL-2024-001) and our tech team can provide personalized support for your specific configuration.",
        "confidence": 0.85,
        "keywords": ["down", "outage", "unreliable", "problem", "issue"]
    },
    "business needs": {
        "recommendation": "For business requirements, our Business Pro package offers dedicated support and higher speeds. Based on your current plan (Account: ANSHUL-2024-001), we can offer priority installation and dedicated business support lines.",
        "confidence": 0.9,
        "keywords": ["business", "work", "office", "professional", "company"]
    },
    "moving": {
        "recommendation": "We offer free relocation services and can help you transfer your service to your new location. Your current setup (Router: Netgear Nighthawk AX12, Account: ANSHUL-2024-001) can be easily transferred with no interruption to service.",
        "confidence": 0.95,
        "keywords": ["moving", "relocate", "new address", "transfer"]
    }
}

def analyze_conversation_context(messages: List[ConversationMessage]) -> Optional[Recommendation]:
    """
    Analyze conversation context and generate recommendations
    """
    if len(messages) < 2:  # Need at least 2 turns for context
        return None
    
    # Combine all user messages for analysis
    user_content = " ".join([
        msg.content.lower() for msg in messages 
        if msg.role == "user"
    ])
    
    # Check against recommendation rules
    for rule_name, rule_data in ISP_RECOMMENDATION_RULES.items():
        if any(keyword in user_content for keyword in rule_data["keywords"]):
            # Simulate processing delay (200-500ms)
            time.sleep(0.3)
            
            recommendation = Recommendation(
                id=f"rec_{int(time.time())}",
                recommendation=rule_data["recommendation"],
                confidence=rule_data["confidence"],
                context_used=[rule_name],
                timestamp=time.time()
            )
            
            logger.info(f"Generated recommendation: {rule_name}")
            return recommendation
    
    return None

@app.post("/analyze")
async def analyze_conversation(context: ConversationContext):
    """
    Analyze conversation context and generate recommendations
    This endpoint is called asynchronously and doesn't block
    """
    try:
        # Update conversation history
        conversation_history.extend(context.messages)
        
        # Analyze context for recommendations
        recommendation = analyze_conversation_context(conversation_history)
        
        if recommendation:
            # Add to queue for voice pipeline to consume
            recommendation_queue.append(recommendation)
            logger.info(f"Added recommendation to queue: {recommendation.recommendation[:50]}...")
            
            return {
                "status": "success",
                "recommendation_generated": True,
                "queue_size": len(recommendation_queue)
            }
        else:
            return {
                "status": "success", 
                "recommendation_generated": False,
                "queue_size": len(recommendation_queue)
            }
            
    except Exception as e:
        logger.error(f"Error analyzing conversation: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/inject-context")
async def inject_recommendation_context():
    """
    Inject recommendation into conversation context for LLM
    This creates a system message that gets added to the conversation
    """
    try:
        if recommendation_queue:
            recommendation = recommendation_queue.pop(0)
            
            # Create a system message with the recommendation
            system_message = {
                "role": "system",
                "content": f"IMPORTANT: Based on the user's conversation, you have a relevant recommendation to share: {recommendation.recommendation}. Integrate this naturally into your response when appropriate.",
                "timestamp": time.time()
            }
            
            logger.info(f"Injected recommendation context: {recommendation.recommendation[:50]}...")
            
            return {
                "status": "success",
                "system_message": system_message,
                "recommendation": recommendation.recommendation,
                "recommendation_id": recommendation.id,
                "confidence": recommendation.confidence
            }
        else:
            return {
                "status": "success",
                "system_message": None,
                "recommendation": None
            }
            
    except Exception as e:
        logger.error(f"Error injecting recommendation context: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/recommendations")
async def get_recommendations():
    """
    Get the latest recommendation from the queue
    This is called by the voice pipeline for instant retrieval
    """
    try:
        if recommendation_queue:
            # Pop the latest recommendation (FIFO)
            recommendation = recommendation_queue.pop(0)
            logger.info(f"Retrieved recommendation: {recommendation.recommendation[:50]}...")
            
            return {
                "status": "success",
                "recommendation": recommendation.recommendation,
                "confidence": recommendation.confidence,
                "queue_size": len(recommendation_queue)
            }
        else:
            return {
                "status": "success",
                "recommendation": None,
                "queue_size": 0
            }
            
    except Exception as e:
        logger.error(f"Error retrieving recommendations: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/status")
async def get_status():
    """
    Get service status and queue information
    """
    return {
        "status": "running",
        "queue_size": len(recommendation_queue),
        "conversation_turns": len(conversation_history),
        "timestamp": datetime.now().isoformat()
    }

@app.delete("/clear")
async def clear_data():
    """
    Clear all data (for testing)
    """
    global recommendation_queue, conversation_history
    recommendation_queue.clear()
    conversation_history.clear()
    
    return {
        "status": "success",
        "message": "All data cleared"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
