import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, timeout, tap } from 'rxjs/operators';

export interface OllamaModel {
  name: string;
  modified_at: string;
  size: number;
  digest: string;
  details: {
    format: string;
    family: string;
    families: string[];
    parameter_size: string;
    quantization_level: string;
  };
}

export interface ModelListResponse {
  models: OllamaModel[];
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  stream?: boolean;
  options?: {
    temperature?: number;
    top_p?: number;
    top_k?: number;
    num_predict?: number;
  };
}

export interface ChatResponse {
  model: string;
  message: ChatMessage;
  done: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class OllamaService {
  private baseUrl = 'http://localhost:11434/api';
  private timeoutDuration = 30000; // 30 seconds timeout

  constructor(private http: HttpClient) {}

  /**
   * Get list of available models from Ollama
   */
  getModels(): Observable<ModelListResponse> {
    return this.http
      .get<ModelListResponse>(`${this.baseUrl}/tags`)
      .pipe(timeout(this.timeoutDuration), catchError(this.handleError));
  }

  /**
   * Send a chat request to Ollama
   */
  chat(request: ChatRequest): Observable<ChatResponse> {
    console.log('Sending request to Ollama API:', request);
    // By default, set stream to false to ensure we get a single complete response
    const nonStreamingRequest = { ...request, stream: false };

    return this.http
      .post<ChatResponse>(`${this.baseUrl}/chat`, nonStreamingRequest)
      .pipe(
        timeout(this.timeoutDuration),
        tap((response) => console.log('Raw API response:', response)),
        catchError(this.handleError)
      );
  }

  /**
   * Send a streaming chat request to Ollama
   * This returns a proper JSON response for each chunk of the stream
   */
  chatStream(request: ChatRequest): Observable<ChatResponse> {
    const streamingRequest = { ...request, stream: true };
    console.log('Sending streaming request to Ollama API:', streamingRequest);

    return new Observable<ChatResponse>((observer) => {
      // Using fetch API for better stream handling
      fetch(`${this.baseUrl}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(streamingRequest),
      })
        .then((response) => {
          console.log(
            'Received initial response:',
            response.status,
            response.statusText
          );

          if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
          }

          if (!response.body) {
            throw new Error('Response body is null');
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';

          // Process the stream
          const processStream = () => {
            reader
              .read()
              .then(({ done, value }) => {
                if (done) {
                  console.log('Stream complete');
                  // Handle any remaining data in buffer
                  if (buffer.trim()) {
                    try {
                      const parsedChunk = JSON.parse(buffer);
                      console.log('Processing final chunk:', parsedChunk);
                      observer.next(parsedChunk);
                    } catch (e) {
                      console.warn('Error parsing final chunk:', buffer, e);
                    }
                  }
                  observer.complete();
                  return;
                }

                // Decode the chunk and add to buffer
                const chunk = decoder.decode(value, { stream: true });
                console.log('Received raw chunk:', chunk);
                buffer += chunk;

                // Process complete JSON objects
                let newlineIndex;
                while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
                  const line = buffer.slice(0, newlineIndex);
                  buffer = buffer.slice(newlineIndex + 1);

                  if (line.trim()) {
                    try {
                      const parsedChunk = JSON.parse(line);
                      console.log('Processing chunk:', parsedChunk);

                      // Ensure we have a valid ChatResponse
                      if (parsedChunk && typeof parsedChunk === 'object') {
                        // Make sure message has the right structure
                        if (
                          !parsedChunk.message ||
                          typeof parsedChunk.message !== 'object'
                        ) {
                          parsedChunk.message = {
                            role: 'assistant',
                            content: '',
                          };
                        }

                        // Skip empty content chunks that aren't the final chunk
                        if (
                          parsedChunk.message?.content === '' &&
                          !parsedChunk.done
                        ) {
                          console.log('Skipping empty content chunk');
                          continue;
                        }

                        // Ensure 'done' property exists
                        if (parsedChunk.done === undefined) {
                          parsedChunk.done = false;
                        }

                        observer.next(parsedChunk);
                      }
                    } catch (e) {
                      console.warn('Error parsing chunk:', line, e);
                    }
                  }
                }

                // Continue reading
                processStream();
              })
              .catch((error) => {
                console.error('Stream reading error:', error);
                observer.error(error);
              });
          };

          // Start processing
          processStream();
        })
        .catch((error) => {
          console.error('Fetch error:', error);
          observer.error(error);
        });

      // Return cleanup function
      return () => {
        // Nothing to clean up for fetch API
        console.log('Stream subscription closed');
      };
    });
  }

  /**
   * Error handler for HTTP requests
   */
  private handleError(error: HttpErrorResponse) {
    let errorMessage = '';

    if (error.error instanceof ErrorEvent) {
      // Client-side error
      errorMessage = `Client Error: ${error.error.message}`;
    } else if (error.name && error.name.includes('Timeout')) {
      errorMessage =
        'Request timed out. Check if Ollama is running and responsive.';
    } else {
      // Server-side error
      errorMessage = `Server Error: ${error.status} - ${
        error.statusText || 'Unknown'
      }`;

      // Check for common issues
      if (error.status === 0) {
        errorMessage =
          'Cannot connect to Ollama server. Make sure Ollama is running on localhost:11434.';
      } else if (error.status === 404) {
        errorMessage =
          'API endpoint not found. Check if the Ollama API version is compatible.';
      } else if (error.status === 400) {
        errorMessage = `Bad request: ${JSON.stringify(error.error)}`;
      } else if (error.status === 500) {
        errorMessage = `Ollama server error: ${JSON.stringify(error.error)}`;
      }
    }

    console.error(errorMessage, error);
    return throwError(() => new Error(errorMessage));
  }
}
