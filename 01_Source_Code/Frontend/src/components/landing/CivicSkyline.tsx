// Two engraved city vignettes leave the centre clear for translated copy.
function Garden({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path fill="#f2dfc1" d="M-9-19c-27 1-29-28-16-34-6-19 11-26 19-25 9-16 32-4 30 12 16 2 17 23 9 28 4 17-14 24-28 18Z" />
      <path d="M0 0v-62M0-21l-19-18m19 9 21-21M0-43l-12-14m24 14v-12M0-13l13-13" />
    </g>
  )
}

function Pavilion({ x }: { x: number }) {
  return (
    <g transform={`translate(${x} 0)`} fill="#f8ead6">
      <path d="M0 270V128h30v142M-3 128h36v-5H-3zM1 123v-21h28v21M-3 102h36l-4-4H1zM2 98q-2-13 13-21 15 8 13 21M15 77V65" />
      <path fill="none" d="M6 123v-16h18v16m-9-16v16M0 136h30M0 142h30M0 206h30M0 213h30M0 258h30M6 204v-51l9-5 9 5v51M6 253v-30h18v30" />
      <path fill="#dfb181" d="M11 193v-29q4-10 8 0v29zM11 244v-12h8v12z" />
    </g>
  )
}

function Sky() {
  return (
    <>
      <path d="M10 224h30v-31h15v-18h19v56h50v-18h63v-21h20v34h22v-36h19v20h9v-12h16v41h16v-26h23v30h22v-9h17v18h47" opacity=".42" />
      <path d="M221 80q6-2 12 5 3-8 11-8m4-21q7-1 11 5 4-7 12-6m-6 44q4-1 9 4 2-6 9-6" />
      <path d="M0 270h407m-391 5h234m20 0h65m-208 6h87m9 0h38M0 286h84" />
    </>
  )
}

export function CivicSkyline() {
  return (
    <div className="civic-skyline" aria-hidden="true">
      <svg viewBox="0 0 410 300" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
        <circle cx="123" cy="125" r="91" fill="#f5d8ac" stroke="none" />
        <circle cx="123" cy="125" r="99" strokeDasharray="1 5" />
        <Sky />
        <path fill="#faecd9" d="M36 270V134h158v136h-42v-59q-2-30-37-43-35 13-37 43v59Z" />
        <path fill="#f2d5b3" d="M69 270v-60q0-36 46-53 46 17 46 53v60h-9v-59q-2-30-37-43-35 13-37 43v59Z" />
        <path d="M61 270V149h108v121M61 243h17m74 0h17M61 248h17m74 0h17M61 141h108M61 120h108v14H61zM61 115h108v5H61z" />
        {Array.from({ length: 11 }, (_, i) => <path key={i} d={`M${66 + i * 9} 131v-8h5v8z`} />)}
        <Pavilion x={30} />
        <Pavilion x={170} />
        <Garden x={18} y={270} />
        <Garden x={217} y={270} scale={0.78} />
        <Garden x={263} y={270} scale={0.54} />
      </svg>
      <svg viewBox="0 0 410 300" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round">
        <g transform="translate(410 0) scale(-1 1)"><Sky /></g>
        <g transform="translate(278 0)" fill="#faebd7">
          <path d="M0 64V8m1 4q12-6 27 0v16q-15-6-27 0" />
          <path d="M-54 132q0-45 46-63v-6H8v6q46 18 46 63Z" />
          <path fill="none" d="M-8 69q-30 14-30 63M-3 69q-13 14-13 63M8 69q30 14 30 63M3 69q13 14 13 63" />
          <path d="M-60 130H60v7H-60zM-52 137H52v34H-52zM-58 163H58v6H-58z" />
          {Array.from({ length: 9 }, (_, i) => <path key={i} fill="#dca772" d={`M${i * 11 - 47} 156v-12h6v12z`} />)}
          <path d="M-141 270v-75h282v75M-146 195v-8h292v8zM-76 185l76-21 76 21ZM-72 196H72v59H-72z" />
          {Array.from({ length: 16 }, (_, i) => (
            <g key={i} transform={`translate(${i * 18 - 135} 0)`}>
              <path d="M-6 200H6v4H4v44h2v5H-6v-5h2v-44h-2Z" />
              <path d="M0 208v36" />
            </g>
          ))}
          <path d="M-144 255h288v15h-288zM-86 260H86m-178 5H92" />
        </g>
        <Garden x={120} y={270} scale={0.65} />
        <Garden x={158} y={270} scale={0.9} />
        <Garden x={397} y={270} scale={1.2} />
      </svg>
    </div>
  )
}
