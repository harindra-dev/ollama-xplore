import {
  Component,
  OnInit,
  ViewChild,
  ElementRef,
  signal,
  computed,
  effect,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { OllamaService } from '../services/ollama.service';
import { Message, ChatState } from '../models/chat.model';
import { catchError, finalize, tap } from 'rxjs/operators';
import { of } from 'rxjs';
import { OllamaStatusComponent } from '../components/ollama-status/ollama-status.component';
import { Nl2BrPipe } from '../pipes/nl2br.pipe';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, OllamaStatusComponent, Nl2BrPipe],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
})
export class ChatComponent implements OnInit {
  @ViewChild('messageContainer') private messageContainer!: ElementRef;
  @ViewChild('userInput') private userInput!: ElementRef;

  protected readonly state = signal<ChatState>({
    messages: [],
    selectedModel: '',
    availableModels: [],
    isLoadingModels: false,
    isGenerating: false,
  });

  protected readonly userMessage = signal('');

  protected readonly messages = computed(() => this.state().messages);
  protected readonly availableModels = computed(
    () => this.state().availableModels
  );
  protected readonly selectedModel = computed(() => this.state().selectedModel);
  protected readonly isGenerating = computed(() => this.state().isGenerating);
  protected readonly error = computed(() => this.state().error);
  protected readonly hasMessages = computed(() => this.messages().length > 0);

  constructor(private ollamaService: OllamaService) {
    // Auto-scroll to bottom when messages change
    effect(() => {
      const messages = this.messages();
      setTimeout(() => this.doScrollToBottom(), 0);
    });
  }

  ngOnInit(): void {
    this.loadModels();
  }

  private loadModels(): void {
    this.state.update((s) => ({ ...s, isLoadingModels: true }));

    this.ollamaService
      .getModels()
      .pipe(
        tap((response) => {
          const availableModels = response.models.map((model) => model.name);
          this.state.update((s) => ({
            ...s,
            availableModels,
            selectedModel: availableModels.length > 0 ? availableModels[0] : '',
            isLoadingModels: false,
          }));
        }),
        catchError((error) => {
          console.error('Error loading models:', error);
          this.state.update((s) => ({
            ...s,
            error: 'Failed to load models. Is Ollama running?',
            isLoadingModels: false,
          }));
          return of(null);
        })
      )
      .subscribe();
  }

  onModelChange(model: string): void {
    this.state.update((s) => ({ ...s, selectedModel: model }));
  }

  sendMessage(): void {
    const content = this.userMessage().trim();
    if (!content || !this.selectedModel() || this.isGenerating()) return;

    // Add user message
    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content,
      timestamp: new Date(),
    };

    // Add temporary assistant message
    const assistantMessage: Message = {
      id: (Date.now() + 1).toString(),
      role: 'assistant',
      content: '',
      timestamp: new Date(),
      isLoading: true,
    };

    // Track accumulated content from the stream
    let accumulatedContent = '';

    // Update state with both messages
    this.state.update((s) => ({
      ...s,
      messages: [...s.messages, userMessage, assistantMessage],
      isGenerating: true,
    }));

    // Clear input
    this.userMessage.set('');

    // Build request
    const messages = this.state()
      .messages.filter((m) => !m.isLoading)
      .map((m) => ({ role: m.role, content: m.content }));

    // Send request to Ollama
    console.log('Sending request to Ollama:', {
      model: this.selectedModel(),
      messages: messages,
    });

    // Use streaming API instead of standard chat API
    this.ollamaService
      .chatStream({
        model: this.selectedModel(),
        messages,
      })
      .pipe(
        tap((response) => {
          console.log('Component received streaming chunk:', response);

          // Validate the response
          if (!response || !response.message) {
            console.warn('Invalid response format:', response);
            return; // Skip this update
          }

          // Update assistant message with each chunk of the response
          this.state.update((s) => {
            const updatedMessages = s.messages.map((m) => {
              if (m.id === assistantMessage.id) {
                // Get the content from the response
                const responseContent = response.message?.content || '';
                console.log('Response content:', responseContent);

                // Only update accumulatedContent if we received non-empty content
                if (responseContent.trim() !== '') {
                  // Replace the accumulated content with the full content from this chunk
                  // This ensures we have the complete content up to this point
                  accumulatedContent += responseContent;
                  console.log(
                    'Updated accumulated content:',
                    accumulatedContent
                  );
                }

                return {
                  ...m,
                  content: accumulatedContent,
                  isLoading: !response.done, // Only mark as not loading when done
                };
              }
              return m;
            });

            return {
              ...s,
              messages: updatedMessages,
              isGenerating: !response.done, // Only stop generating when done
            };
          });

          // Force scroll to bottom on each update
          setTimeout(() => this.doScrollToBottom(), 0);
        }),
        catchError((error) => {
          console.error('Error generating response:', error);
          console.error('Error details:', {
            status: error.status,
            statusText: error.statusText,
            error: error.error,
            message: error.message,
          });

          // Update assistant message with error
          this.state.update((s) => {
            const updatedMessages = s.messages.map((m) => {
              if (m.id === assistantMessage.id) {
                return {
                  ...m,
                  content: `Error: ${
                    error.message ||
                    'Failed to connect to Ollama. Is Ollama running?'
                  }`,
                  isLoading: false,
                };
              }
              return m;
            });

            return {
              ...s,
              messages: updatedMessages,
              isGenerating: false,
              error:
                'Failed to generate response. Check if Ollama is running on localhost:11434.',
            };
          });
          return of(null);
        }),
        finalize(() => {
          // This will run regardless of success or error
          console.log('Stream finalized, final content:', accumulatedContent);

          // Check if the message is still loading after the stream is done
          const currentMessages = this.state().messages;
          const assistantMessageInState = currentMessages.find(
            (m) => m.id === assistantMessage.id
          );

          if (assistantMessageInState && assistantMessageInState.isLoading) {
            console.warn(
              'Message still in loading state after stream completion'
            );

            // Force update to non-loading state
            this.state.update((s) => {
              const updatedMessages = s.messages.map((m) => {
                if (m.id === assistantMessage.id) {
                  return {
                    ...m,
                    isLoading: false,
                    content:
                      accumulatedContent ||
                      'No response received from Ollama. Please try again.',
                  };
                }
                return m;
              });

              return {
                ...s,
                messages: updatedMessages,
                isGenerating: false,
              };
            });
          }

          // Ensure generating state is reset
          this.state.update((s) => ({ ...s, isGenerating: false }));

          // Focus back on input field
          setTimeout(() => {
            if (this.userInput) {
              this.userInput.nativeElement.focus();
            }
          }, 0);
        })
      )
      .subscribe();
  }

  clearChat(): void {
    this.state.update((s) => ({ ...s, messages: [] }));
  }

  private doScrollToBottom(): void {
    if (this.messageContainer) {
      this.messageContainer.nativeElement.scrollTop =
        this.messageContainer.nativeElement.scrollHeight;
    }
  }
}
