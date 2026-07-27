import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

// jsdom não implementa scrollIntoView (não há layout de verdade). O chat
// chama isso a cada mensagem nova para rolar até o fim.
Element.prototype.scrollIntoView = vi.fn();
