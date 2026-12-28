/** Shown until the browser has read what is kept. Drawn on the server, so it uses the brand mark as is. */
export function Splash() {
  return (
    <div className="splash">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/mark.svg" alt="" width={132} height={132} />
      <span>Sartha</span>
    </div>
  );
}
