import sharp from 'sharp';

const file = process.argv[2];
const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;

const isLight = (i) => data[i] > 225 && data[i + 1] > 225 && data[i + 2] > 225;

function runs(flags) {
  const out = [];
  let start = -1;
  flags.forEach((f, i) => {
    if (f && start < 0) start = i;
    if (!f && start >= 0) { out.push([start, i - 1]); start = -1; }
  });
  if (start >= 0) out.push([start, flags.length - 1]);
  return out;
}

const cols = Array.from({ length: width }, (_, x) => {
  let light = 0;
  for (let y = 0; y < height; y++) if (isLight((y * width + x) * 3)) light++;
  return light / height > 0.9;
});
const rows = Array.from({ length: height }, (_, y) => {
  let light = 0;
  for (let x = 0; x < width; x++) if (isLight((y * width + x) * 3)) light++;
  return light / width > 0.9;
});

console.log(file.split('/').pop(), `${width}x${height}`);
console.log(' col gutters', JSON.stringify(runs(cols)));
console.log(' row gutters', JSON.stringify(runs(rows)));
