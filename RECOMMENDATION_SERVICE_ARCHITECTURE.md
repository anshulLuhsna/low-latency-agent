# Recommendation Service Architecture

## 🎯 **Overview**
A parallel recommendation service that analyzes user conversations in real-time and provides contextual recommendations for ISP services without impacting the core voice pipeline performance.

## 🏗️ **System Architecture**

### **Core Components**
1. **Main Voice Pipeline**: STT → LLM → TTS (unchanged)
2. **Recommendation Service**: Async audio analysis → Context accumulation → Recommendation generation
3. **Prompt Injection System**: Seamless integration of recommendations into agent prompts

### **Data Flow**
```
User Audio Input
├── Main Pipeline (Real-time)
│   └── STT → LLM → TTS
└── Recommendation Service (Async)
    ├── Audio Processing
    ├── Context Accumulation
    ├── Recommendation Generation
    └── Prompt Injection (Next Turn)
```

## 🔄 **Recommendation Service Workflow**

### **Trigger Mechanism**
- **Invoked**: Every time user speaks (on `UserStartedSpeaking` event)
- **Processes**: All conversation history + current audio
- **Responds**: Only when sufficient context is available
- **Injects**: Recommendations into next agent turn silently

### **Context Analysis**
- **Conversation History**: Full transcript of user-agent interaction
- **Audio Analysis**: User's tone, urgency, specific keywords
- **Context Window**: All available conversation data
- **Decision Logic**: Hardcoded rules for ISP service recommendations

## 🎯 **ISP Demo Implementation**

### **Hardcoded Recommendation Rules**
```javascript
// Example recommendation triggers
const recommendationRules = {
  "slow internet": "speed upgrade",
  "high bill": "cost optimization",
  "reliability issues": "premium support",
  "moving": "relocation services",
  "business needs": "business plans"
};
```

### **Simulated Service Behavior**
- **Processing Delay**: 200-500ms (simulating real API call)
- **Context Threshold**: Minimum 2-3 conversation turns
- **Recommendation Format**: Simple string injection
- **Storage**: In-memory conversation history

### **Recommendation Examples**
- "Based on your concerns about slow internet, I recommend our Fiber 1G plan"
- "For your business needs, our Business Pro package might be ideal"
- "Since you're moving, we offer free relocation services"

## 🛠️ **Technical Implementation**

### **Integration Points**
1. **Audio Capture**: Hook into existing `Mic.tsx` audio processing
2. **Event Triggers**: Use `UserStartedSpeaking` event from Deepgram
3. **Context Storage**: In-memory conversation history
4. **Prompt Injection**: Modify agent prompt before LLM processing

### **Key Files to Modify**
- `src/app/components/body/Body.tsx` - Main integration point
- `src/app/lib/RecommendationService.ts` - New service (to be created)
- `src/app/lib/ContextManager.ts` - New context storage (to be created)

### **Storage Strategy**
- **In-Memory**: Conversation history stored in component state
- **Session-Based**: Recommendations persist for conversation duration
- **No Persistence**: Demo doesn't require database storage

## 🚀 **Implementation Phases**

### **Phase 1: Basic Setup**
- Create recommendation service structure
- Implement context accumulation
- Add hardcoded ISP recommendation rules

### **Phase 2: Integration**
- Hook into voice pipeline events
- Implement prompt injection mechanism
- Add simulated processing delays

### **Phase 3: Demo Enhancement**
- Add recommendation logging
- Implement context threshold logic
- Test with various conversation scenarios

## 📊 **Expected Behavior**

### **User Experience**
- User speaks normally about internet issues
- Agent responds with standard conversation
- Recommendations appear naturally in agent's next response
- No visible latency or interruption

### **Developer Experience**
- Clear logging of recommendation triggers
- Easy to modify recommendation rules
- Simple to add new recommendation types
- Minimal impact on existing codebase

## 🔧 **Configuration Options**

### **Recommendation Settings**
- **Context Threshold**: Minimum turns before recommendations
- **Processing Delay**: Simulated API response time
- **Recommendation Frequency**: How often to inject recommendations
- **Context Window**: How much history to consider

### **Demo Customization**
- **ISP Services**: Easily modify available services
- **Trigger Keywords**: Update recommendation triggers
- **Response Templates**: Customize recommendation text
- **Context Rules**: Adjust when recommendations are made

## 🎯 **Success Metrics**

### **Performance**
- Zero impact on voice pipeline latency
- Recommendations appear within 1-2 turns
- No blocking of main conversation flow

### **User Experience**
- Natural conversation flow
- Relevant recommendations
- Seamless integration

This architecture provides a solid foundation for implementing the recommendation service demo while maintaining the performance and user experience of the core voice agent.
