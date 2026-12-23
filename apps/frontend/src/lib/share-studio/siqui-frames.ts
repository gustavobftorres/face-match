import { computeCoverCrop } from "./formats";
import { ShareFramePreset, ShareRenderContext } from "./types";

const LOOP_SECONDS = 5;

function loopPhase(timeSec: number, animated: boolean): number {
  if (!animated) return 0;
  return ((timeSec % LOOP_SECONDS) / LOOP_SECONDS) * Math.PI * 2;
}

function getPaletteColors(renderCtx: ShareRenderContext) {
  const motif = renderCtx.palette.length >= 6
    ? renderCtx.palette
    : ["#F7B519", "#F383AA", "#BA78D3", "#E6511A", "#6D238E", "#82C5B6"];
  return {
    cream: renderCtx.theme.canvasBg || "#FCF9F2",
    ink: renderCtx.theme.ink || "#211E1D",
    mustard: motif[0],
    pink: motif[1],
    lilac: motif[2],
    orange: motif[3],
    purple: motif[4],
    mint: motif[5],
  };
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCroppedPhoto(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  zoom: number
) {
  const srcW = image.naturalWidth || image.width;
  const srcH = image.naturalHeight || image.height;
  const crop = computeCoverCrop(srcW, srcH, w, h, zoom);
  ctx.save();
  roundedRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, x, y, w, h);
  ctx.restore();
}

function drawDaisy(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rotation: number,
  centerColor: string,
  inkColor: string,
  petalColor = "#FFFDF8"
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  const strokeWidth = Math.max(1.8, radius * 0.09);
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = inkColor;
  ctx.fillStyle = petalColor;
  for (let i = 0; i < 8; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.beginPath();
    ctx.ellipse(0, -radius * 0.56, radius * 0.22, radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = centerColor;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  rotation: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.beginPath();
  const inner = radius * 0.28;
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? radius : inner;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawOrganicPetal(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rotation: number,
  color: string,
  inkColor?: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  if (inkColor) {
    ctx.lineWidth = Math.max(2, Math.min(rx, ry) * 0.06);
    ctx.strokeStyle = inkColor;
    ctx.stroke();
  }
  ctx.restore();
}

function drawGroovySquiggle(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  amplitude: number,
  waves: number,
  phase: number,
  color: string,
  lineWidth: number
) {
  ctx.save();
  ctx.beginPath();
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  const steps = 36;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const offset = Math.sin(t * Math.PI * 2 * waves + phase) * amplitude;
    const px = x1 + dx * t + nx * offset;
    const py = y1 + dy * t + ny * offset;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = "round";
  ctx.stroke();
  ctx.restore();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawBrandPill(
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement | null,
  brandName: string,
  eventName: string,
  brandHandle: string,
  cx: number,
  cy: number,
  maxWidth: number,
  scale: number,
  bgColor: string,
  inkColor: string,
  accentColor: string
) {
  const pillH = Math.round(74 * scale);
  const padX = Math.round(22 * scale);
  const iconSize = Math.round(46 * scale);
  const gap = Math.round(14 * scale);

  ctx.save();
  ctx.font = `700 ${Math.round(24 * scale)}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
  const primaryLabel = truncateText(
    ctx,
    eventName || brandName,
    Math.max(120 * scale, maxWidth - padX * 2 - iconSize - gap)
  );
  const titleW = ctx.measureText(primaryLabel).width;

  ctx.font = `600 ${Math.round(17 * scale)}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
  const subLabel = brandHandle || brandName;
  const subW = ctx.measureText(subLabel).width;

  const pillW = Math.min(maxWidth, padX * 2 + iconSize + gap + Math.max(titleW, subW) + 8 * scale);
  const x = cx - pillW / 2;
  const y = cy - pillH / 2;

  ctx.shadowColor = "rgba(33, 30, 29, 0.16)";
  ctx.shadowBlur = 22 * scale;
  ctx.shadowOffsetY = 8 * scale;
  roundedRectPath(ctx, x, y, pillW, pillH, pillH / 2);
  ctx.fillStyle = bgColor;
  ctx.fill();

  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(2, 2.5 * scale);
  ctx.strokeStyle = inkColor;
  ctx.stroke();

  const iconCx = x + padX + iconSize / 2;
  const iconCy = y + pillH / 2;
  if (logo) {
    ctx.drawImage(logo, iconCx - iconSize / 2, iconCy - iconSize / 2, iconSize, iconSize);
  } else {
    drawDaisy(ctx, iconCx, iconCy, iconSize * 0.48, 0, accentColor, inkColor);
  }

  const textX = x + padX + iconSize + gap;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = inkColor;
  ctx.font = `700 ${Math.round(22 * scale)}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
  ctx.fillText(primaryLabel, textX, cy - 2 * scale);

  ctx.fillStyle = inkColor;
  ctx.globalAlpha = 0.72;
  ctx.font = `600 ${Math.round(16 * scale)}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
  ctx.fillText(subLabel, textX, cy + 20 * scale);
  ctx.restore();
}

function renderColorMosaic(renderCtx: ShareRenderContext) {
  const { ctx, width, height, image, logo, brandName, brandHandle, eventName, timeSec, animated } = renderCtx;
  const phase = loopPhase(timeSec, animated);
  const c = getPaletteColors(renderCtx);
  const scale = width / 1080;
  const isStory = height / width > 1.45;

  ctx.fillStyle = c.cream;
  ctx.fillRect(0, 0, width, height);

  const driftX = animated ? Math.sin(phase) * 18 * scale : 0;
  const driftY = animated ? Math.cos(phase) * 16 * scale : 0;

  const arrangements = [
    { x: 0.08, y: 0.06, rx: 190, ry: 120, rot: -0.35, color: c.orange },
    { x: 0.34, y: 0.03, rx: 170, ry: 105, rot: 0.25, color: c.mustard },
    { x: 0.68, y: 0.04, rx: 185, ry: 115, rot: -0.2, color: c.pink },
    { x: 0.94, y: 0.08, rx: 175, ry: 130, rot: 0.45, color: c.lilac },
    { x: 0.03, y: 0.32, rx: 115, ry: 180, rot: 0.18, color: c.mint },
    { x: 0.97, y: 0.36, rx: 120, ry: 175, rot: -0.22, color: c.orange },
    { x: 0.04, y: 0.68, rx: 125, ry: 185, rot: -0.18, color: c.pink },
    { x: 0.96, y: 0.7, rx: 125, ry: 175, rot: 0.24, color: c.mustard },
    { x: 0.12, y: 0.94, rx: 200, ry: 135, rot: 0.32, color: c.purple },
    { x: 0.46, y: 0.96, rx: 210, ry: 120, rot: -0.15, color: c.orange },
    { x: 0.84, y: 0.94, rx: 205, ry: 135, rot: -0.38, color: c.mint },
  ];

  arrangements.forEach((item, idx) => {
    const sign = idx % 2 === 0 ? 1 : -1;
    const pulse = animated ? 1 + Math.sin(phase + idx * 0.9) * 0.06 : 1;
    drawOrganicPetal(
      ctx,
      item.x * width + driftX * sign * 0.6,
      item.y * height + driftY * sign * 0.6,
      item.rx * scale * pulse,
      item.ry * scale * pulse,
      item.rot + (animated ? Math.sin(phase + idx) * 0.08 : 0),
      item.color
    );
  });

  drawGroovySquiggle(
    ctx,
    70 * scale,
    (isStory ? 175 : 95) * scale,
    width - 70 * scale,
    (isStory ? 175 : 95) * scale,
    14 * scale,
    5,
    phase,
    c.ink,
    6 * scale
  );
  drawGroovySquiggle(
    ctx,
    70 * scale,
    height - (isStory ? 230 : 120) * scale,
    width - 70 * scale,
    height - (isStory ? 230 : 120) * scale,
    14 * scale,
    5,
    -phase,
    c.ink,
    6 * scale
  );

  const padX = Math.round(92 * scale);
  const topOffset = Math.round((isStory ? 235 : 132) * scale);
  const bottomOffset = Math.round((isStory ? 285 : 162) * scale);
  const photoW = width - padX * 2;
  const photoH = height - topOffset - bottomOffset;
  const photoRadius = Math.round(48 * scale);
  const zoom = animated ? 1.02 + Math.cos(phase) * 0.015 : 1;

  ctx.save();
  ctx.translate(padX + photoW / 2, topOffset + photoH / 2);
  ctx.rotate(animated ? Math.sin(phase) * 0.008 : 0);
  ctx.translate(-(padX + photoW / 2), -(topOffset + photoH / 2));

  ctx.save();
  roundedRectPath(ctx, padX - 14 * scale, topOffset - 14 * scale, photoW + 28 * scale, photoH + 28 * scale, photoRadius + 10 * scale);
  ctx.fillStyle = c.cream;
  ctx.fill();
  ctx.lineWidth = Math.max(3, 5 * scale);
  ctx.strokeStyle = c.ink;
  ctx.stroke();
  ctx.restore();

  drawCroppedPhoto(ctx, image, padX, topOffset, photoW, photoH, photoRadius, zoom);
  ctx.restore();

  const confetti = [
    { x: 0.14, y: 0.17, r: 14, color: c.cream },
    { x: 0.86, y: 0.16, r: 16, color: c.mustard },
    { x: 0.08, y: 0.5, r: 14, color: c.orange },
    { x: 0.92, y: 0.52, r: 15, color: c.lilac },
    { x: 0.2, y: 0.84, r: 14, color: c.mint },
    { x: 0.82, y: 0.85, r: 15, color: c.pink },
  ];
  confetti.forEach((dot, idx) => {
    const dy = animated ? Math.sin(phase + idx * 1.1) * 10 * scale : 0;
    ctx.beginPath();
    ctx.arc(dot.x * width, dot.y * height + dy, dot.r * scale, 0, Math.PI * 2);
    ctx.fillStyle = dot.color;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, 2.5 * scale);
    ctx.strokeStyle = c.ink;
    ctx.stroke();
  });

  drawDaisy(ctx, width - padX + 4 * scale, topOffset + 8 * scale, 50 * scale, phase, c.mustard, c.ink);
  drawDaisy(ctx, padX - 4 * scale, topOffset + photoH - 6 * scale, 46 * scale, -phase, c.lilac, c.ink);

  drawBrandPill(
    ctx,
    logo,
    brandName,
    eventName,
    brandHandle,
    width / 2,
    height - Math.round((isStory ? 124 : 76) * scale),
    width - 130 * scale,
    scale,
    c.cream,
    c.ink,
    c.mustard
  );
}

function renderPolaroidPista(renderCtx: ShareRenderContext) {
  const { ctx, width, height, image, logo, brandName, brandHandle, eventName, timeSec, animated } = renderCtx;
  const phase = loopPhase(timeSec, animated);
  const c = getPaletteColors(renderCtx);
  const scale = width / 1080;
  const isStory = height / width > 1.45;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, c.orange);
  grad.addColorStop(0.35, c.pink);
  grad.addColorStop(0.7, c.lilac);
  grad.addColorStop(1, c.purple);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const glowShift = animated ? Math.sin(phase) * 70 * scale : 0;
  drawOrganicPetal(ctx, width * 0.16 + glowShift, height * 0.14, 240 * scale, 180 * scale, 0.3, c.mustard);
  drawOrganicPetal(ctx, width * 0.86 - glowShift, height * 0.86, 260 * scale, 190 * scale, -0.4, c.mint);

  const cardMarginX = Math.round(86 * scale);
  const cardTop = Math.round((isStory ? 220 : 108) * scale);
  const cardBottom = Math.round((isStory ? 220 : 108) * scale);
  const cardW = width - cardMarginX * 2;
  const cardH = height - cardTop - cardBottom;
  const cardRadius = Math.round(36 * scale);
  const tilt = animated ? Math.sin(phase) * 0.016 : -0.015;

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate(tilt);
  ctx.translate(-width / 2, -height / 2);

  ctx.save();
  ctx.shadowColor = "rgba(33, 30, 29, 0.34)";
  ctx.shadowBlur = 50 * scale;
  ctx.shadowOffsetY = 24 * scale;
  roundedRectPath(ctx, cardMarginX, cardTop, cardW, cardH, cardRadius);
  ctx.fillStyle = c.cream;
  ctx.fill();
  ctx.restore();

  roundedRectPath(ctx, cardMarginX, cardTop, cardW, cardH, cardRadius);
  ctx.lineWidth = Math.max(3, 5 * scale);
  ctx.strokeStyle = c.ink;
  ctx.stroke();

  const innerPad = Math.round(42 * scale);
  const footerH = Math.round((isStory ? 210 : 156) * scale);
  const photoX = cardMarginX + innerPad;
  const photoY = cardTop + innerPad;
  const photoW = cardW - innerPad * 2;
  const photoH = cardH - innerPad - footerH;
  const zoom = animated ? 1.015 + Math.sin(phase) * 0.015 : 1;

  drawCroppedPhoto(ctx, image, photoX, photoY, photoW, photoH, Math.round(22 * scale), zoom);

  ctx.save();
  roundedRectPath(ctx, photoX, photoY, photoW, photoH, Math.round(22 * scale));
  ctx.lineWidth = Math.max(2, 3 * scale);
  ctx.strokeStyle = c.ink;
  ctx.stroke();
  ctx.restore();

  const footerCenterY = photoY + photoH + footerH / 2;
  const logoSize = Math.round(68 * scale);
  const logoX = photoX + 4 * scale;
  if (logo) {
    ctx.drawImage(logo, logoX, footerCenterY - logoSize / 2, logoSize, logoSize);
  } else {
    drawDaisy(ctx, logoX + logoSize / 2, footerCenterY, logoSize * 0.48, phase, c.mustard, c.ink);
  }

  const textX = logoX + logoSize + 20 * scale;
  const maxTextW = photoW - logoSize - 32 * scale;
  ctx.save();
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = c.ink;
  ctx.font = `800 ${Math.round(30 * scale)}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
  ctx.fillText(truncateText(ctx, eventName || brandName, maxTextW), textX, footerCenterY - 4 * scale);

  ctx.fillStyle = c.orange;
  ctx.font = `700 ${Math.round(20 * scale)}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
  ctx.fillText(brandHandle || brandName, textX, footerCenterY + 28 * scale);
  ctx.restore();

  drawGroovySquiggle(
    ctx,
    photoX,
    photoY + photoH + 22 * scale,
    photoX + 160 * scale,
    photoY + photoH + 22 * scale,
    5 * scale,
    3,
    phase,
    c.mustard,
    5 * scale
  );

  ctx.restore();

  drawDaisy(ctx, cardMarginX + 18 * scale, cardTop + 12 * scale, 54 * scale, phase, c.mustard, c.ink);
  drawDaisy(ctx, width - cardMarginX - 12 * scale, height - cardBottom - 10 * scale, 48 * scale, -phase, c.pink, c.ink);
  drawSparkle(ctx, width - cardMarginX - 24 * scale, cardTop - 22 * scale, 26 * scale, c.cream, phase);
  drawSparkle(ctx, cardMarginX + 26 * scale, height - cardBottom + 24 * scale, 22 * scale, c.mustard, -phase);
}

function renderCleanBadge(renderCtx: ShareRenderContext) {
  const { ctx, width, height, image, logo, brandName, brandHandle, eventName, timeSec, animated } = renderCtx;
  const phase = loopPhase(timeSec, animated);
  const c = getPaletteColors(renderCtx);
  const scale = width / 1080;
  const zoom = animated ? 1.02 + Math.sin(phase) * 0.015 : 1;

  drawCroppedPhoto(ctx, image, 0, 0, width, height, 0, zoom);

  const grad = ctx.createLinearGradient(0, height * 0.72, 0, height);
  grad.addColorStop(0, "rgba(33, 30, 29, 0)");
  grad.addColorStop(1, "rgba(33, 30, 29, 0.72)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, height * 0.72, width, height * 0.28);

  const stripeH = Math.round(18 * scale);
  const stripeColors = [c.mustard, c.pink, c.lilac, c.orange, c.mint];
  const segmentW = width / stripeColors.length;
  stripeColors.forEach((color, idx) => {
    const offset = animated ? ((timeSec / LOOP_SECONDS) * width) % width : 0;
    const x = (idx * segmentW + offset) % width;
    ctx.fillStyle = color;
    ctx.fillRect(x, height - stripeH, segmentW + 2, stripeH);
    if (x + segmentW > width) {
      ctx.fillRect(x - width, height - stripeH, segmentW + 2, stripeH);
    }
  });

  drawBrandPill(
    ctx,
    logo,
    brandName,
    eventName,
    brandHandle,
    width / 2,
    height - Math.round(92 * scale),
    width - 120 * scale,
    scale,
    c.cream,
    c.ink,
    c.mustard
  );
}

export const SIQUI_SHARE_PRESETS: ShareFramePreset[] = [
  {
    id: "color-mosaic",
    label: "Mosaico Cores",
    description: "Arranjos orgânicos com as cores da Siqui nas bordas",
    previewColors: ["#E6511A", "#82C5B6", "#BA78D3", "#F7B519"],
    supportsAnimation: true,
    render: renderColorMosaic,
  },
  {
    id: "polaroid-pista",
    label: "Polaroid Pista",
    description: "Moldura retrô sobre fundo degradê vibrante",
    previewColors: ["#E6511A", "#F383AA", "#BA78D3", "#FCF9F2"],
    supportsAnimation: true,
    render: renderPolaroidPista,
  },
  {
    id: "clean-badge",
    label: "Selo Siqui",
    description: "Foto cheia com barra animada e assinatura",
    previewColors: ["#FCF9F2", "#F7B519", "#E6511A", "#82C5B6"],
    supportsAnimation: true,
    render: renderCleanBadge,
  },
];
