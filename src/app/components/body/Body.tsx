"use client";

import { ListenModel, SpeechModel, ThinkModel } from "@/app/lib/Models"
import { Mic } from "../mic/Mic";
import { useState, useRef } from "react";
import { AgentEvents, DeepgramClient, type AgentLiveClient } from "@deepgram/sdk";
import { voiceAgentLog } from "@/app/lib/Logger";
import { recommendationService } from "@/app/lib/RecommendationService";

// Extend window interface for recommendation injection
declare global {
    interface Window {
        recommendationToInject?: string;
    }
}

/**
 * Main voice agent interface component
 * Handles authentication, connection, audio processing, and conversation display
 */
export const Body = () => {
    // UI and connection state
    const [micState, setMicState] = useState<"open" | "loading" | "closed">("closed");
    const [error, setError] = useState<string | null>(null);
    const [token, setToken] = useState<string | null>(null);
    const [connected, setConnected] = useState<boolean>(false);

    // Agent configuration
    const [listenModel, setListenModel] = useState<ListenModel>(ListenModel.General);
    const [thinkModel, setThinkModel] = useState<ThinkModel>(ThinkModel.Claude);
    const [speechModel, setSpeechModel] = useState<SpeechModel>(SpeechModel.Thalia);

    // Client and conversation state
    const [client, setClient] = useState<AgentLiveClient | null>(null);
    const [transcript, setTranscript] = useState<Array<{ role: string, content: string }>>([]);
    const [isAgentSpeaking, setIsAgentSpeaking] = useState<boolean>(false);
    
    // Recommendation logging state
    const [recommendationLogs, setRecommendationLogs] = useState<Array<{ 
        timestamp: string, 
        type: string, 
        message: string, 
        data?: any 
    }>>([]);

    // Audio playback management refs
    const audioContextRef = useRef<AudioContext | null>(null);
    const currentAudioSourceRef = useRef<AudioBufferSourceNode | null>(null);
    const nextStartTimeRef = useRef<number>(0);
    const audioQueueRef = useRef<Uint8Array[]>([]);
    const audioProcessingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    // Helper function to add essential logs only
    const addEssentialLog = (type: string, message: string, data?: any) => {
        const log = {
            timestamp: new Date().toLocaleTimeString(),
            type,
            message,
            data
        };
        setRecommendationLogs(prev => [...prev, log]);
        console.log(`🔍 [${type}]:`, message, data || '');
    };

    // Initialize or get audio context
    const getAudioContext = async (): Promise<AudioContext> => {
        if (!audioContextRef.current) {
            audioContextRef.current = new AudioContext();
            console.log("🔊 AUDIO: Created new AudioContext");
        }

        // Resume audio context if suspended (required for modern browsers)
        if (audioContextRef.current.state === 'suspended') {
            await audioContextRef.current.resume();
            console.log("▶️ AUDIO: Resumed AudioContext after user interaction");
        }

        return audioContextRef.current;
    };

    // Stop any currently playing audio
    const stopCurrentAudio = () => {
        if (currentAudioSourceRef.current) {
            try {
                currentAudioSourceRef.current.stop();
                console.log("🛑 AUDIO: Stopped current audio playback");
            } catch {
                // Audio might already be stopped
                console.log("⚠️ AUDIO: Audio already stopped");
            }
            currentAudioSourceRef.current = null;
        }
        setIsAgentSpeaking(false);
    };

    // === AUTHENTICATION ===
    const authenticate = () => {
        voiceAgentLog.auth("Starting authentication process...");
        fetch("/api/token", {
            method: "GET",
            headers: {
                "Content-Type": "application/json"
            }
        }).then(async response => {
            if (response.ok) {
                const data = await response.json();
                voiceAgentLog.auth("Authentication successful - Token received and stored");
                setToken(data.token);
            } else {
                const errorText = await response.text();
                voiceAgentLog.error(`Authentication failed: ${errorText}`);
                setError(`Authentication failed: ${errorText}`);
            }
        }).catch((error) => {
            voiceAgentLog.error(`Authentication failed: ${error.message}`);
            setError(`Authentication failed: ${error.message}`);
        })
    }

    // === CONNECTION MANAGEMENT ===
    const disconnect = () => {
        if (!client) {
            console.warn("⚠️ DISCONNECT: No client connected to disconnect.");
            setError("No client connected to disconnect.");
            return;
        }

        console.log("🔌 DISCONNECTING: Initiating graceful shutdown...");
        try {
            client.disconnect();
            console.log("✅ DISCONNECT: Client disconnected successfully");
        } catch (error) {
            console.error("❌ DISCONNECT ERROR:", error);
        }

        // Stop any playing audio
        stopCurrentAudio();

        // Close audio context
        if (audioContextRef.current) {
            audioContextRef.current.close();
            audioContextRef.current = null;
            console.log("🔊 AUDIO: Closed AudioContext");
        }

        // Clean up state
        setClient(null);
        setConnected(false);
        setMicState("closed");
        setToken(null);
        setError(null);
        setTranscript([]);

        // Clear audio queue and reset timing
        audioQueueRef.current = [];
        nextStartTimeRef.current = 0;
        setIsAgentSpeaking(false);
        
        // Clear any pending audio processing timeout
        if (audioProcessingTimeoutRef.current) {
            clearTimeout(audioProcessingTimeoutRef.current);
            audioProcessingTimeoutRef.current = null;
        }
        
        console.log("🧹 CLEANUP: All state cleared, ready for new connection");
    }

    const connect = () => {
        if (!token) {
            setError("No token available. Please authenticate first.");
            return;
        }

        voiceAgentLog.connection("Creating Deepgram Agent client...");
        const client = new DeepgramClient({ accessToken: token }).agent();
        setClient(client);

        voiceAgentLog.connection("Deepgram Agent client created successfully");
        client.once(AgentEvents.Welcome, async (welcomeMessage) => {
            voiceAgentLog.agentEvent("Welcome - Connected to Deepgram agent", welcomeMessage);
            
            const settings = {
                audio: {
                    input: {
                        encoding: "linear16",
                        sample_rate: 24000
                    },
                    output: {
                        encoding: "linear16",
                        sample_rate: 24000,
                        container: "none"
                    }
                },
                agent: {
                    greeting: "Hi! I'm your internet service assistant. How can I help you today?",
                    listen: {
                        provider: {
                            type: "deepgram",
                            model: listenModel,
                        }
                    },
                    speak: {
                        provider: {
                            type: "deepgram",
                            model: speechModel
                        }
                    },
                    think: {
                        provider: {
                            type: thinkModel === ThinkModel.Claude ? "anthropic" : "open_ai",
                            model: thinkModel
                        }
                    }
                }
            }
            
            voiceAgentLog.agentEvent("Applying agent configuration", settings);
            client.configure(settings)
        })
        client.once(AgentEvents.SettingsApplied, (appliedSettings) => {
            voiceAgentLog.agentEvent("SettingsApplied - Configuration successful", appliedSettings);
            setConnected(true);
            setMicState("open");

            // Initialize audio context for immediate playback readiness
            getAudioContext().then(() => {
                console.log("🔊 AUDIO: AudioContext initialized and ready for agent responses");
            }).catch(error => {
                console.error("❌ AUDIO: Failed to initialize AudioContext:", error);
            });

            // Set up keep-alive mechanism
            console.log("💓 KEEPALIVE: Starting keep-alive mechanism");
            client.keepAlive();
            const keepAliveInterval = setInterval(() => {
                if (client) {
                    console.log("💓 KEEPALIVE: Sending keep-alive ping");
                    client.keepAlive();
                } else {
                    clearInterval(keepAliveInterval);
                }
            }, 8000);
        })
        client.on(AgentEvents.Error, (error) => {
            voiceAgentLog.error("Agent error occurred", error);
            setError(`Agent error: ${error.message}`);
        })
        client.on(AgentEvents.Audio, async (audio: Uint8Array) => {
            voiceAgentLog.audio(`Audio chunk received: ${audio.length} bytes`);
            // Add chunk to queue for sequential playback
            audioQueueRef.current.push(audio);
            
            // Clear any existing timeout to batch process audio chunks
            if (audioProcessingTimeoutRef.current) {
                clearTimeout(audioProcessingTimeoutRef.current);
            }
            
            // Debounce audio processing to batch chunks together
            audioProcessingTimeoutRef.current = setTimeout(() => {
                processAudioQueue();
            }, 50); // 50ms debounce
        })
        client.on(AgentEvents.AgentAudioDone, () => {
            voiceAgentLog.agentEvent("AgentAudioDone - Agent finished speaking");
            // Don't set isAgentSpeaking false here - let the queue finish
        })

        // Process queued audio chunks for seamless playback
        const processAudioQueue = async () => {
            if (audioQueueRef.current.length === 0) return;

            try {
                const audioContext = await getAudioContext();
                const currentTime = audioContext.currentTime;

                // Initialize start time if this is the first chunk
                if (nextStartTimeRef.current < currentTime) {
                    nextStartTimeRef.current = currentTime;
                }

                // Process all queued chunks sequentially
                while (audioQueueRef.current.length > 0) {
                    const audioChunk = audioQueueRef.current.shift()!;

                    // Convert raw audio bytes to linear16 format
                    const audioData = new Int16Array(audioChunk.buffer);

                    if (audioData.length === 0) continue; // Skip empty chunks

                    // Create AudioBuffer for this chunk at 24kHz
                    const buffer = audioContext.createBuffer(1, audioData.length, 24000);
                    const channelData = buffer.getChannelData(0);

                    // Convert Int16 to Float32 for Web Audio API
                    for (let i = 0; i < audioData.length; i++) {
                        channelData[i] = audioData[i] / 0x7FFF; // Normalize to [-1, 1]
                    }

                    // Create and configure audio source
                    const source = audioContext.createBufferSource();
                    source.buffer = buffer;
                    source.connect(audioContext.destination);

                    // Schedule this chunk to start exactly when the previous one ends
                    const startTime = nextStartTimeRef.current;
                    source.start(startTime);

                    // Update next start time to end of this chunk
                    nextStartTimeRef.current = startTime + buffer.duration;

                    setIsAgentSpeaking(true);

                    // Set up completion handler for the last chunk
                    source.onended = () => {
                        // Check if this was the last scheduled chunk and add a small delay
                        setTimeout(() => {
                            if (audioContext.currentTime >= nextStartTimeRef.current - 0.1) {
                                if (audioQueueRef.current.length === 0) {
                                    setIsAgentSpeaking(false);
                                    voiceAgentLog.audio("Agent finished speaking");
                                }
                            }
                        }, 100); // 100ms delay to prevent premature completion detection
                    };

                    currentAudioSourceRef.current = source;
                }

            } catch (error) {
                const errorMessage = error instanceof Error ? error.message : String(error);
                voiceAgentLog.error("Audio queue processing error", errorMessage);
            }
        }
        client.on(AgentEvents.ConversationText, (message) => {
            let processedContent = message.content;
            
            // Clean the message content to remove markdown formatting for TTS
            const cleanedContent = processedContent
                .replace(/\*\*(.*?)\*\*/g, '$1') // Remove bold markdown
                .replace(/\*(.*?)\*/g, '$1') // Remove italic markdown
                .replace(/#{1,6}\s*/g, '') // Remove headers
                .replace(/`(.*?)`/g, '$1') // Remove code formatting
                .replace(/\[(.*?)\]\(.*?\)/g, '$1'); // Remove links, keep text
            
            const cleanedMessage = { ...message, content: cleanedContent };
            
            voiceAgentLog.conversation(`${message.role.toUpperCase()}: "${cleanedContent}"`, cleanedMessage);
            setTranscript(prev => [...prev, { role: message.role, content: cleanedContent }]);
            
            // Add message to recommendation service (use original content for analysis)
            recommendationService.addMessage(message.role, message.content);
            
            // Show only user messages and assistant responses
            if (message.role === 'user') {
                addEssentialLog("USER", `You said: "${cleanedContent}"`);
            } else if (message.role === 'assistant') {
                addEssentialLog("BOT", `Bot responded: "${cleanedContent}"`);
            }
        })

        // === EVENT HANDLERS ===
        // Additional event handlers for comprehensive logging
        client.on(AgentEvents.UserStartedSpeaking, () => {
            voiceAgentLog.agentEvent("UserStartedSpeaking - User began speaking");
            addEssentialLog("DEBUG", "User started speaking - triggering analysis");
            
            // Handle user interruption: clear audio queue and stop playback
            audioQueueRef.current = [];
            nextStartTimeRef.current = 0;
            setIsAgentSpeaking(false);
            voiceAgentLog.audio("User interruption - cleared audio queue");
            
            // Trigger recommendation analysis (async, non-blocking)
            console.log('🔍 RECOMMENDATION: Starting analysis from UserStartedSpeaking event');
            recommendationService.analyzeConversation()
                .then(result => {
                    console.log('🔍 RECOMMENDATION: Analysis completed', result);
                    if (result.recommendation_generated) {
                        addEssentialLog("ANALYSIS", "Recommendation generated from conversation", {
                            queueSize: result.queue_size,
                            status: result.status
                        });
                        
                        // Try to inject recommendation into the conversation
                        recommendationService.injectRecommendationContext()
                            .then(injectionResult => {
                                if (injectionResult && injectionResult.recommendation) {
                                    console.log('💡 RECOMMENDATION: Injecting into conversation', injectionResult.recommendation);
                                    addEssentialLog("CONTEXT", `💡 Recommendation available: "${injectionResult.recommendation.substring(0, 100)}..."`);
                                    
                                    // Store the recommendation for injection via InjectAgentMessage
                                    window.recommendationToInject = injectionResult.recommendation;
                                    
                                    // Try to inject immediately if agent is not speaking
                                    if (!isAgentSpeaking) {
                                        console.log('💡 INJECTING: Sending recommendation via InjectAgentMessage immediately', window.recommendationToInject);
                                        try {
                                            client.send(JSON.stringify({
                                                type: "InjectAgentMessage",
                                                message: window.recommendationToInject
                                            }));
                                            
                                            // Clear the recommendation after injection
                                            window.recommendationToInject = null;
                                            addEssentialLog("CONTEXT", "✅ Recommendation injected immediately");
                                        } catch (error) {
                                            console.error('❌ INJECTION: Failed to send InjectAgentMessage', error);
                                            addEssentialLog("ERROR", "Failed to inject recommendation", error.message);
                                        }
                                    }
                                }
                            })
                            .catch(error => {
                                console.log('💡 RECOMMENDATION: Injection failed', error);
                            });
                    } else if (result.status === 'debounced') {
                        addEssentialLog("DEBUG", "Analysis skipped (debounced)");
                    }
                })
                .catch(error => {
                    console.error('❌ RECOMMENDATION: Analysis failed', error);
                    addEssentialLog("ERROR", "Analysis failed", error.message);
                });
        });

        client.on(AgentEvents.AgentStartedSpeaking, async (data) => {
            voiceAgentLog.agentEvent("AgentStartedSpeaking - Agent began response", data);
            addEssentialLog("DEBUG", "Agent started speaking");
            console.log('🎯 AGENT EVENT: AgentStartedSpeaking triggered', data);
        });

        client.on(AgentEvents.Close, (closeEvent) => {
            voiceAgentLog.connection("Agent connection closed", closeEvent);
        });

        // Handle injection refused events
        client.on('InjectionRefused', (data) => {
            console.log('❌ INJECTION: Agent refused injection', data);
            addEssentialLog("ERROR", "Recommendation injection was refused - agent was busy");
        });

        // Handle successful injection completion
        client.on('AgentAudioDone', (data) => {
            console.log('✅ INJECTION: Agent finished speaking injected message', data);
            addEssentialLog("CONTEXT", "✅ Recommendation injection completed");
        });
    }

    // === UI RENDER ===
    return (
        <main className="dg-section dg-text-center">
            <div className="dg-hero-title">
                Voice agent
            </div>

            {error && (
                <div className="dg-status dg-status--error">
                    {error}
                </div>
            )}

            <Mic state={micState} client={client} onError={setError} />

            {!token && (
                <div className="dg-card">
                    <h2 className="dg-section-heading">Welcome</h2>
                    <p className="dg-status dg-status--info">
                        Click the button below to authenticate with Deepgram and start your voice conversation.
                    </p>
                    <button className="btn btn--primary btn--large" onClick={authenticate}>
                        🔐 Authenticate with Deepgram
                    </button>
                </div>
            )}

            {token && !connected && (
                <div className="dg-card">
                    <h2 className="dg-section-heading">Agent Configuration</h2>
                    <form className="form">
                        <div className="form__group">
                            <label>
                                <span>Listen Model:</span>
                                <select
                                    className="form__input"
                                    name="listen"
                                    value={listenModel}
                                    onChange={(e) => setListenModel(e.target.value as ListenModel)}
                                >
                                    <option value={ListenModel.General}>General Purpose</option>
                                    <option value={ListenModel.Medical}>Medical</option>
                                </select>
                            </label>
                        </div>
                        <div className="form__group">
                            <label>
                                <span>Think Model:</span>
                                <select
                                    className="form__input"
                                    name="think"
                                    value={thinkModel}
                                    onChange={(e) => setThinkModel(e.target.value as ThinkModel)}
                                >
                                    <option value={ThinkModel.Claude}>Claude</option>
                                    <option value={ThinkModel.GPT}>GPT</option>
                                </select>
                            </label>
                        </div>
                        <div className="form__group">
                            <label>
                                <span>Speech Model:</span>
                                <select
                                    className="form__input"
                                    name="speech"
                                    value={speechModel}
                                    onChange={(e) => setSpeechModel(e.target.value as SpeechModel)}
                                >
                                    <option value={SpeechModel.Thalia}>Thalia</option>
                                    <option value={SpeechModel.Andromeda}>Andromeda</option>
                                    <option value={SpeechModel.Helena}>Helena</option>
                                    <option value={SpeechModel.Apollo}>Apollo</option>
                                    <option value={SpeechModel.Arcas}>Arcas</option>
                                    <option value={SpeechModel.Aries}>Aries</option>
                                </select>
                            </label>
                        </div>
                        <div className="form__group">
                            <button className="btn btn--primary btn--large" type="button" onClick={connect}>
                                🚀 Connect to Agent
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {connected && (
                <>
                    <div className="dg-card">
                        <h2 className="dg-section-heading">Voice Agent Connected</h2>
                        <div className={`dg-status ${isAgentSpeaking ? 'dg-status--primary' : 'dg-status--success'}`}>
                            {isAgentSpeaking ? '🔊 Agent is speaking...' : '✅ Ready for conversation'}
                        </div>
                        <div className="dg-status dg-status--info" style={{ marginTop: 'var(--dg-space-2)' }}>
                            🔍 Recommendation Service: Active
                        </div>
                        <button className="btn btn--secondary" onClick={disconnect}>
                            🔌 Disconnect
                        </button>
                    </div>

                    <div className="dg-card">
                        <h2 className="dg-section-heading">Conversation Transcript</h2>
                        <div className="dg-card dg-card--compact" style={{
                            maxHeight: '300px',
                            overflowY: 'auto',
                            textAlign: 'left',
                            minHeight: '150px'
                        }}>
                            {transcript.length === 0 ? (
                                <div className="dg-status dg-status--info">
                                    <em>Conversation will appear here...</em>
                                </div>
                            ) : (
                                transcript.map((message, index) => (
                                    <div key={index} className="dg-card dg-card--compact" style={{
                                        marginBottom: 'var(--dg-space-3)',
                                        backgroundColor: message.role === 'user'
                                            ? 'rgba(19, 239, 147, 0.1)'
                                            : 'rgba(20, 154, 251, 0.1)',
                                        borderColor: message.role === 'user'
                                            ? 'var(--dg-primary)'
                                            : 'var(--dg-secondary)'
                                    }}>
                                        <strong style={{ color: message.role === 'user' ? 'var(--dg-primary)' : 'var(--dg-secondary)' }}>
                                            {message.role === 'user' ? '🗣️ You' : '🤖 Assistant'}:
                                        </strong>
                                        <div style={{ marginTop: 'var(--dg-space-2)' }}>
                                            {message.content}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>

                    <div className="dg-card">
                        <h2 className="dg-section-heading">💬 Conversation Activity</h2>
                        <div className="dg-card dg-card--compact" style={{
                            maxHeight: '300px',
                            overflowY: 'auto',
                            textAlign: 'left',
                            minHeight: '150px',
                            backgroundColor: 'rgba(255, 255, 255, 0.05)'
                        }}>
                            {recommendationLogs.length === 0 ? (
                                <div className="dg-status dg-status--info">
                                    <em>Conversation activity will appear here...</em>
                                </div>
                            ) : (
                                recommendationLogs.map((log, index) => (
                                    <div key={index} className="dg-card dg-card--compact" style={{
                                        marginBottom: 'var(--dg-space-2)',
                                        padding: 'var(--dg-space-2)',
                                        backgroundColor: log.type === 'ERROR' 
                                            ? 'rgba(255, 0, 0, 0.1)'
                                            : log.type === 'CONTEXT'
                                            ? 'rgba(0, 255, 0, 0.1)'
                                            : log.type === 'ANALYSIS'
                                            ? 'rgba(0, 0, 255, 0.1)'
                                            : log.type === 'USER'
                                            ? 'rgba(19, 239, 147, 0.1)'
                                            : log.type === 'BOT'
                                            ? 'rgba(20, 154, 251, 0.1)'
                                            : 'rgba(255, 255, 0, 0.1)',
                                        borderLeft: `4px solid ${
                                            log.type === 'ERROR' ? '#ff0000' :
                                            log.type === 'CONTEXT' ? '#00ff00' :
                                            log.type === 'ANALYSIS' ? '#0000ff' :
                                            log.type === 'USER' ? '#13ef93' :
                                            log.type === 'BOT' ? '#149afb' :
                                            '#ffff00'
                                        }`
                                    }}>
                                        <div style={{ 
                                            display: 'flex', 
                                            justifyContent: 'space-between', 
                                            alignItems: 'center',
                                            marginBottom: 'var(--dg-space-1)'
                                        }}>
                                            <strong style={{ 
                                                color: log.type === 'ERROR' ? '#ff0000' :
                                                       log.type === 'CONTEXT' ? '#00ff00' :
                                                       log.type === 'ANALYSIS' ? '#0000ff' :
                                                       log.type === 'USER' ? '#13ef93' :
                                                       log.type === 'BOT' ? '#149afb' :
                                                       '#ffff00'
                                            }}>
                                                {log.type === 'USER' ? '🗣️' : 
                                                 log.type === 'BOT' ? '🤖' :
                                                 log.type === 'CONTEXT' ? '💡' :
                                                 log.type === 'ANALYSIS' ? '🔍' :
                                                 log.type === 'ERROR' ? '❌' : '📝'} {log.message}
                                            </strong>
                                            <small style={{ color: '#666' }}>{log.timestamp}</small>
                                        </div>
                                        {log.data && (
                                            <div style={{ 
                                                fontSize: '0.9em', 
                                                color: '#888',
                                                marginTop: 'var(--dg-space-1)',
                                                fontFamily: 'monospace',
                                                backgroundColor: 'rgba(0, 0, 0, 0.1)',
                                                padding: 'var(--dg-space-1)',
                                                borderRadius: '4px'
                                            }}>
                                                {log.type === 'CONTEXT' && log.data.fullRecommendation ? (
                                                    <div>
                                                        <div style={{ fontWeight: 'bold', marginBottom: '4px' }}>Full Recommendation:</div>
                                                        <div style={{ whiteSpace: 'pre-wrap', lineHeight: '1.4' }}>
                                                            {log.data.fullRecommendation}
                                                        </div>
                                                        {log.data.confidence && (
                                                            <div style={{ marginTop: '8px', fontSize: '0.8em' }}>
                                                                Confidence: {Math.round(log.data.confidence * 100)}%
                                                            </div>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                                                        {JSON.stringify(log.data, null, 2)}
                                                    </pre>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                        <div style={{ display: 'flex', gap: 'var(--dg-space-2)', marginTop: 'var(--dg-space-2)' }}>
                            <button 
                                className="btn btn--secondary btn--small" 
                                onClick={() => setRecommendationLogs([])}
                            >
                                🧹 Clear Logs
                            </button>
                            <button 
                                className="btn btn--primary btn--small" 
                                onClick={async () => {
                                    console.log('🧪 MANUAL: Testing context injection');
                                    addEssentialLog("TEST", "Manual context injection test");
                                    const result = await recommendationService.injectRecommendationContext();
                                    if (result && result.system_message) {
                                        addEssentialLog("CONTEXT", `💡 Manual injection: "${result.recommendation?.substring(0, 100)}..."`);
                                    } else {
                                        addEssentialLog("TEST", "No recommendations available for manual injection");
                                    }
                                }}
                            >
                                🧪 Test Injection
                            </button>
                        </div>
                    </div>
                </>
            )}

        </main>
    );
}