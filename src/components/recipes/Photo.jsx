import { useEffect, useState } from 'react';

function initial(name) {
  const chars = Array.from(name || '');
  return chars[0] || '菜';
}

export default function Photo({ name, src, className = '' }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className={`rv-photo rv-photo-empty ${className}`.trim()} aria-hidden="true">
        {initial(name)}
      </div>
    );
  }

  return (
    <img
      className={`rv-photo ${className}`.trim()}
      src={src}
      alt=""
      onError={() => setFailed(true)}
    />
  );
}
