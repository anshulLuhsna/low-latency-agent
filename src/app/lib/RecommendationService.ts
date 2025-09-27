/**
 * Recommendation Service Integration
 * Handles communication with the Python recommendation API
 */

interface ConversationMessage {
  role: string;
  content: string;
  timestamp: number;
}

interface RecommendationResponse {
  status: string;
  recommendation?: string;
  confidence?: number;
  queue_size?: number;
}

interface AnalysisResponse {
  status: string;
  recommendation_generated: boolean;
  queue_size: number;
}

class RecommendationService {
  private baseUrl: string;
  private conversationHistory: ConversationMessage[] = [];
  private lastAnalysisTime: number = 0;
  private analysisDebounceMs: number = 2000; // 2 seconds debounce

  constructor(baseUrl: string = 'http://localhost:8001') {
    this.baseUrl = baseUrl;
  }

  /**
   * Add a message to conversation history
   */
  addMessage(role: string, content: string): void {
    this.conversationHistory.push({
      role,
      content,
      timestamp: Date.now()
    });
  }

  /**
   * Analyze conversation context (async, non-blocking)
   * This is called when user starts speaking
   */
  async analyzeConversation(): Promise<any> {
    try {
      // Debounce analysis calls to prevent duplicates
      const now = Date.now();
      if (now - this.lastAnalysisTime < this.analysisDebounceMs) {
        console.log('🔍 RECOMMENDATION: Analysis debounced (too recent)');
        return { status: 'debounced', recommendation_generated: false, queue_size: 0 };
      }
      this.lastAnalysisTime = now;

      const requestBody = {
        messages: this.conversationHistory
      };
      
      console.log('🔍 RECOMMENDATION: Sending analysis request', {
        conversationLength: this.conversationHistory.length,
        messages: this.conversationHistory.map(msg => ({
          role: msg.role,
          content: msg.content.substring(0, 50) + '...'
        }))
      });

      const response = await fetch(`${this.baseUrl}/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        throw new Error(`Analysis failed: ${response.statusText}`);
      }

      const result: AnalysisResponse = await response.json();
      console.log('🔍 RECOMMENDATION: Analysis completed', {
        generated: result.recommendation_generated,
        queueSize: result.queue_size
      });

      return result;

    } catch (error) {
      console.error('❌ RECOMMENDATION: Analysis failed', error);
      throw error;
    }
  }

  /**
   * Get the latest recommendation (instant retrieval)
   * This is called before agent response
   */
  async getRecommendation(): Promise<string | null> {
    try {
      const response = await fetch(`${this.baseUrl}/recommendations`);
      
      if (!response.ok) {
        throw new Error(`Recommendation fetch failed: ${response.statusText}`);
      }

      const result: RecommendationResponse = await response.json();
      
      if (result.recommendation) {
        console.log('💡 RECOMMENDATION: Retrieved recommendation', {
          recommendation: result.recommendation.substring(0, 50) + '...',
          confidence: result.confidence,
          queueSize: result.queue_size
        });
        return result.recommendation;
      }

      return null;

    } catch (error) {
      console.error('❌ RECOMMENDATION: Failed to get recommendation', error);
      return null;
    }
  }

  /**
   * Inject recommendation context into conversation for LLM
   * This creates a system message that provides context to the LLM
   */
  async injectRecommendationContext(): Promise<any> {
    try {
      console.log('🧠 RECOMMENDATION: Requesting context injection');
      
      const response = await fetch(`${this.baseUrl}/inject-context`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        }
      });
      
      if (!response.ok) {
        throw new Error(`Context injection failed: ${response.statusText}`);
      }

      const result = await response.json();
      
      if (result.system_message) {
        console.log('🧠 RECOMMENDATION: Context injection successful', {
          systemMessage: result.system_message.content,
          recommendation: result.recommendation?.substring(0, 50) + '...'
        });
        return result; // Return the full result object
      } else {
        console.log('🧠 RECOMMENDATION: No recommendations available for injection');
      }

      return null;

    } catch (error) {
      console.error('❌ RECOMMENDATION: Failed to inject context', error);
      return null;
    }
  }

  /**
   * Get service status
   */
  async getStatus(): Promise<any> {
    try {
      const response = await fetch(`${this.baseUrl}/status`);
      return await response.json();
    } catch (error) {
      console.error('❌ RECOMMENDATION: Failed to get status', error);
      return null;
    }
  }

  /**
   * Clear all data (for testing)
   */
  async clearData(): Promise<void> {
    try {
      await fetch(`${this.baseUrl}/clear`, { method: 'DELETE' });
      this.conversationHistory = [];
      console.log('🧹 RECOMMENDATION: Data cleared');
    } catch (error) {
      console.error('❌ RECOMMENDATION: Failed to clear data', error);
    }
  }

  /**
   * Get conversation history
   */
  getConversationHistory(): ConversationMessage[] {
    return [...this.conversationHistory];
  }
}

// Export singleton instance
export const recommendationService = new RecommendationService();
export default RecommendationService;
