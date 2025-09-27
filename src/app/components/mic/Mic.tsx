"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { type AgentLiveClient } from "@deepgram/sdk";
import { voiceAgentLog } from "@/app/lib/Logger";

interface MicProps {
  state: "open" | "closed" | "loading";
  client?: AgentLiveClient | null;
  onError?: (error: string) => void;
}

export const Mic = ({ state, client, onError }: MicProps) => {
  const [isRecording, setIsRecording] = useState(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const isRecordingRef = useRef(false);
  
  // Audio batching for better performance
  const audioBufferRef = useRef<Int16Array[]>([]);
  const batchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
        const BATCH_SIZE = 32768; // 32KB batches (balanced)
        const BATCH_DELAY = 1000; // 1000ms max delay (1 second for reasonable buffering)
        const MIN_BATCH_SIZE = 16384; // 16KB minimum batch size (smaller)

  // Firefox detection
  const isFirefox = typeof window !== 'undefined' && navigator.userAgent.includes('Firefox');

  // Function to batch and send audio data
  const batchAndSendAudio = (audioData: Int16Array) => {
    if (!client) return;

    // Add to buffer
    audioBufferRef.current.push(audioData);

    // Clear existing timeout
    if (batchTimeoutRef.current) {
      clearTimeout(batchTimeoutRef.current);
    }

    // Check if we have enough data to send immediately
    const totalSamples = audioBufferRef.current.reduce((sum, arr) => sum + arr.length, 0);
    
    if (totalSamples >= BATCH_SIZE) {
      // Send immediately if we have enough data
      sendBatchedAudio();
        } else if (totalSamples >= MIN_BATCH_SIZE && audioBufferRef.current.length >= 20) {
          // Send if we have minimum batch size AND at least 20 chunks (reasonable buffering)
          sendBatchedAudio();
    } else {
      // Set timeout to send after delay
      batchTimeoutRef.current = setTimeout(() => {
        sendBatchedAudio();
      }, BATCH_DELAY);
    }
  };

  // Function to send batched audio data
  const sendBatchedAudio = () => {
    if (!client || audioBufferRef.current.length === 0) return;

    // Combine all buffered audio data
    const totalSamples = audioBufferRef.current.reduce((sum, arr) => sum + arr.length, 0);
    const combinedAudio = new Int16Array(totalSamples);
    
    let offset = 0;
    for (const audioData of audioBufferRef.current) {
      combinedAudio.set(audioData, offset);
      offset += audioData.length;
    }

    // Convert to buffer and send
    const audioBuffer = combinedAudio.buffer;
    
    try {
      client.send(audioBuffer);
      voiceAgentLog.microphone(`Sent batched audio: ${audioBuffer.byteLength} bytes (${audioBufferRef.current.length} chunks)`);
    } catch (error) {
      voiceAgentLog.error(`Error sending batched audio: ${error}`);
      onError?.(`Error sending audio: ${error}`);
    }

    // Clear buffer and timeout
    audioBufferRef.current = [];
    if (batchTimeoutRef.current) {
      clearTimeout(batchTimeoutRef.current);
      batchTimeoutRef.current = null;
    }
  };

  // === RECORDING CONTROL ===
  const startRecording = useCallback(async () => {
    try {
      voiceAgentLog.microphone("Starting real-time microphone streaming...");

      // Firefox-specific getUserMedia constraints
      let audioConstraints;
      if (isFirefox) {
        // Firefox ignores most constraints anyway, so use minimal approach
        audioConstraints = {
          echoCancellation: true,
          noiseSuppression: false,  // Explicitly false - but Firefox may ignore this
          // Skip other constraints that Firefox ignores
        };

      } else {
        // Chrome/Safari: Full constraints
        audioConstraints = {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          sampleRate: 24000, // Match agent configuration
          channelCount: 1
        };

      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints
      });

      streamRef.current = stream;


      // Firefox-specific handling for sample rate mismatch
      let audioContext;
      if (isFirefox) {
        // Firefox ignores getUserMedia sampleRate and provides 48kHz
        // Create AudioContext with no constraints to match Firefox's default
        audioContext = new AudioContext();


        // Ensure AudioContext is running
        if (audioContext.state === 'suspended') {
          await audioContext.resume();
          // Give Firefox a moment to fully initialize
          await new Promise(resolve => setTimeout(resolve, 100));
        }
      } else {
        // Chrome/Safari: Use optimized 24kHz as requested
        audioContext = new AudioContext({ sampleRate: 24000 });

      }
      audioContextRef.current = audioContext;


      // Create audio source from stream
      const source = audioContext.createMediaStreamSource(stream);
      sourceRef.current = source;

        // Use 16384 buffer size (maximum allowed) with ULTRA aggressive batching for maximum performance
        const processor = audioContext.createScriptProcessor(16384, 1, 1);
      
      processorRef.current = processor;

      processor.onaudioprocess = (audioProcessingEvent) => {
        if (!client) return;

        const inputBuffer = audioProcessingEvent.inputBuffer;
        const inputData = inputBuffer.getChannelData(0);

        // Firefox: Downsample 48kHz to 24kHz to match Chrome/Safari
        let processedData;
        if (isFirefox) {
          // Downsample from 48kHz to 24kHz (take every other sample)
          const downsampledLength = Math.floor(inputData.length / 2);
          processedData = new Float32Array(downsampledLength);
          for (let i = 0; i < downsampledLength; i++) {
            processedData[i] = inputData[i * 2]; // Simple decimation
          }


        } else {
          // Chrome/Safari: Use original 24kHz data
          processedData = inputData;
        }

        // Convert to linear16 format for agent compatibility
        const pcmData = new Int16Array(processedData.length);
        for (let i = 0; i < processedData.length; i++) {
          // Clamp to prevent distortion
          const sample = Math.max(-1, Math.min(1, processedData[i]));
          pcmData[i] = Math.round(sample * 0x7FFF);
        }

        // Use batching system instead of sending immediately
        batchAndSendAudio(pcmData);
      };

      source.connect(processor);
      processor.connect(audioContext.destination);

      isRecordingRef.current = true;
      setIsRecording(true);

      voiceAgentLog.microphone(`Real-time microphone streaming started (${audioContext.sampleRate}Hz)`);

    } catch (error) {
      voiceAgentLog.error(`Error starting microphone: ${error}`);
      onError?.(`Microphone access error: ${error}`);
    }
  }, [client, onError, isFirefox]);

  const stopRecording = useCallback(() => {
    voiceAgentLog.microphone("Stopping microphone streaming...");
    
    // Send any remaining batched audio
    if (audioBufferRef.current.length > 0) {
      sendBatchedAudio();
    }
    
    // Clear batching timeout
    if (batchTimeoutRef.current) {
      clearTimeout(batchTimeoutRef.current);
      batchTimeoutRef.current = null;
    }
    
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }

    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }

    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }

    // Clear audio buffer
    audioBufferRef.current = [];

    isRecordingRef.current = false;
    setIsRecording(false);
    voiceAgentLog.microphone("Microphone streaming stopped");
  }, []);

  useEffect(() => {
    if (state === "open" && client && !isRecordingRef.current) {
      startRecording();
    } else if (state === "closed" && isRecordingRef.current) {
      stopRecording();
    }

    return () => {
      if (isRecordingRef.current) {
        stopRecording();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, client]); // Exclude function deps to prevent infinite loop


  if (state === "loading") {
    return (
      <div className="dg-status dg-status--warning">
        🎤 Loading microphone...
      </div>
    );
  }

  if (state === "closed") {
    return (
      <div className="dg-status dg-status--info">
        🔇 Microphone disconnected
      </div>
    );
  }



  return (
    <div className={`dg-status ${isRecording ? 'dg-status--success' : 'dg-status--primary'}`}>
      {isRecording ? (
        <>🎙️ Streaming audio to agent ({isFirefox ? '48kHz' : '24kHz'} linear16)</>
      ) : (
        <>🎤 Microphone ready for real-time streaming</>
      )}
    </div>
  );
};