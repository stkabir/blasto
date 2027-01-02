/** Para poner en HTML, también dentro de un atributo, un texto que viene de afuera. */
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
