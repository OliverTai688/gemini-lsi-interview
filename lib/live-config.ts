import { Modality, type LiveConnectConfig } from "@google/genai";
import { systemPrompt } from "@/messages/system";

export const LIVE_API_VERSION = "v1beta";
export const LIVE_MODEL = "gemini-2.5-flash-native-audio-preview-09-2025";

export const LIVE_CONFIG: LiveConnectConfig = {
  responseModalities: [Modality.AUDIO],
  inputAudioTranscription: {},
  outputAudioTranscription: {},
  systemInstruction: systemPrompt,
};
