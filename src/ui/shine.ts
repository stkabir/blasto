// =====================================================
// Brillo que recorre solo los trazos de un SVG. La máscara
// queda fija y dentro se mueve una luz con `transform`, así
// que la animación no repinta el dibujo.
// =====================================================
const urls = new Map<string, string>();

export function svgUrl(svg: string): string {
  let url = urls.get(svg);
  if (!url) {
    url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    urls.set(svg, url);
  }
  return url;
}

/** `image` es la dirección del dibujo (svgUrl para un SVG, que debe ser un documento completo); cuenta lo opaco. */
export function shine(image: string): string {
  const url = `url('${image.replace(/'/g, '%27')}')`;
  return `<span class="shine" style="-webkit-mask-image:${url};mask-image:${url}"><i></i></span>`;
}
