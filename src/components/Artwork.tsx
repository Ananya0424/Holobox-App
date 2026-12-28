import { useState } from 'react';
import type { Item } from '../services/types';

const HUES: [string, string][] = [
  ['#ffb59e', '#f3a6c8'],
  ['#8fd0ff', '#b3b9ff'],
  ['#8fe6c6', '#93cdf6'],
  ['#f7a3c4', '#c3b0fb'],
  ['#ffcd84', '#ffa994'],
  ['#aebfff', '#96ddea'],
];

function seedOf(text: string) {
  let hash = 2166136261;
  for (const letter of text) hash = Math.imul(hash ^ letter.codePointAt(0)!, 16777619);
  return hash >>> 0;
}

const initials = (name: string) => {
  const words = name.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words.at(-1)![0] : name.slice(0, 2)).toUpperCase();
};

/** Drawn for items without a picture. The name decides the look, so it never changes between visits. */
function Generated({ name }: { name: string }) {
  const seed = seedOf(name);
  const [light, deep] = HUES[(seed >>> 13) % HUES.length];
  const angle = (seed >> 4) % 360;
  const x = 20 + ((seed >> 9) % 60);
  return (
    <div
      className="absolute inset-0 grid place-items-center overflow-hidden [container-type:size]"
      style={{
        background: `radial-gradient(120% 130% at ${x}% 122%, ${light}, transparent 68%), radial-gradient(150% 150% at ${100 - x}% -15%, ${deep}, transparent 95%), #f6f8ff`,
      }}
    >
      {[0, 1, 2].map((ring) => (
        <div
          key={ring}
          className="absolute aspect-square rounded-[28%] border border-white/80"
          style={{ height: `${64 + ring * 38}%`, transform: `rotate(${angle + ring * 14}deg)`, opacity: 0.8 - ring * 0.25 }}
        />
      ))}
      <span className="relative font-display font-light text-ink/85" style={{ fontSize: 'min(30cqh, 24cqw)' }}>
        {initials(name)}
      </span>
    </div>
  );
}

/** The picture of a video or project. Pictures that do not fit the frame sit on a blurred copy of themselves. */
export function Artwork({ item, className = '' }: { item: Item; className?: string }) {
  const [failed, setFailed] = useState('');
  const [fit, setFit] = useState<'cover' | 'contain'>('cover');
  const show = item.thumbnail && failed !== item.thumbnail;
  return (
    <div className={`relative overflow-hidden bg-sunken ${className}`}>
      {show ? (
        <>
          {fit === 'contain' && <img src={item.thumbnail} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-xl" />}
          <img
            src={item.thumbnail}
            alt=""
            draggable={false}
            className={`absolute inset-0 h-full w-full ${fit === 'cover' ? 'object-cover object-top' : 'object-contain'}`}
            onError={() => setFailed(item.thumbnail)}
            onLoad={({ currentTarget: image }) => {
              const box = image.parentElement!.getBoundingClientRect();
              const difference = image.naturalWidth / image.naturalHeight / (box.width / box.height);
              setFit(difference > 1.5 || difference < 0.7 ? 'contain' : 'cover');
            }}
          />
        </>
      ) : (
        <Generated name={item.name} />
      )}
    </div>
  );
}
