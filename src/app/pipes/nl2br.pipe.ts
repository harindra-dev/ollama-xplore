import { Pipe, PipeTransform } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

@Pipe({
  name: 'nl2br',
  standalone: true,
})
export class Nl2BrPipe implements PipeTransform {
  constructor(private sanitizer: DomSanitizer) {}

  transform(value: string): SafeHtml {
    if (!value) {
      return '';
    }

    // Replace newlines with <br> tags and sanitize the result
    const withBrs = value.replace(/(\r\n|\r|\n)/g, '<br />');
    return this.sanitizer.bypassSecurityTrustHtml(withBrs);
  }
}
