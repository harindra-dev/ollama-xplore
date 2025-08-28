import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { catchError, map, of, timer } from 'rxjs';

@Component({
  selector: 'app-ollama-status',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div *ngIf="!isRunning()" class="status-container error">
      <h3>⚠️ Ollama is not running</h3>
      <p>Please make sure Ollama is installed and running on your computer.</p>
      <div class="instructions">
        <h4>Installation Instructions:</h4>
        <ol>
          <li>
            Download Ollama from
            <a href="https://ollama.com" target="_blank">ollama.com</a>
          </li>
          <li>Install and launch the Ollama application</li>
          <li>
            Pull a model using the command line:
            <pre>ollama pull llama3</pre>
          </li>
          <li>Refresh this page once Ollama is running</li>
        </ol>
        <button (click)="checkStatus()" class="refresh-button">
          Check Again
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .status-container {
        padding: 16px;
        border-radius: 8px;
        margin-bottom: 16px;
      }

      .error {
        background-color: #fff0f0;
        border: 1px solid #ffccd1;
        color: #e11d48;
      }

      .instructions {
        background-color: #fff;
        padding: 12px;
        border-radius: 6px;
        margin-top: 12px;
        color: #333;
      }

      h3 {
        margin-top: 0;
        margin-bottom: 8px;
      }

      h4 {
        margin-top: 0;
        margin-bottom: 8px;
      }

      ol {
        margin-left: 20px;
        padding-left: 0;
      }

      li {
        margin-bottom: 8px;
      }

      pre {
        background-color: #f5f5f5;
        padding: 8px;
        border-radius: 4px;
        overflow-x: auto;
        margin: 8px 0;
      }

      .refresh-button {
        background-color: #0369a1;
        color: white;
        border: none;
        padding: 8px 16px;
        border-radius: 4px;
        cursor: pointer;
        margin-top: 12px;
        font-weight: 500;
      }

      .refresh-button:hover {
        background-color: #0284c7;
      }
    `,
  ],
})
export class OllamaStatusComponent implements OnInit {
  protected readonly isRunning = signal(true);

  constructor(private http: HttpClient) {}

  ngOnInit(): void {
    // Wait a moment before checking to avoid immediate errors on page load
    timer(500).subscribe(() => this.checkStatus());
  }

  checkStatus(): void {
    this.http
      .get('http://localhost:11434/api/version')
      .pipe(
        map(() => true),
        catchError(() => of(false))
      )
      .subscribe((isRunning) => {
        this.isRunning.set(isRunning);
      });
  }
}
