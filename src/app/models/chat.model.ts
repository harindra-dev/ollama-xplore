export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: Date;
  isLoading?: boolean;
}

export interface ChatState {
  messages: Message[];
  selectedModel: string;
  availableModels: string[];
  isLoadingModels: boolean;
  isGenerating: boolean;
  error?: string;
}
