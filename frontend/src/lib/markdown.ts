import { marked } from 'marked';
import DOMPurify from 'dompurify';

/**
 * Render challenge descriptions (and any other user-authored markdown) to
 * sanitized HTML. marked handles GFM and keeps single newlines as breaks,
 * which is what challenge authors expect from the admin textarea.
 */
export const renderMarkdown = (content: string): { __html: string } => {
    try {
        const raw = marked.parse(content || '', { breaks: true, gfm: true }) as string;
        return { __html: DOMPurify.sanitize(raw) };
    } catch {
        return { __html: content || '' };
    }
};
