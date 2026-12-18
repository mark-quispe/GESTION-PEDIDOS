import { useId } from "react";

const paper = "var(--entry-surface)";
const ink = "currentColor";
const pale = "var(--desk)";
const accent = "var(--entry-link)";
const repeat = (count:number) => Array.from({length:count}, (_,i)=>i);

function Dimension({x,y,parts,vertical=false}:{x:number;y:number;parts:number[];vertical?:boolean}) {
  const total=parts.reduce((a,b)=>a+b,0);
  let offset=0;
  return <g transform={`translate(${x} ${y}) rotate(${vertical?-90:0})`} strokeWidth="1">
    <path d={`M-6 0H${total+6}`}/>
    {[...parts,0].map((length,i)=>{
      const start=offset;
      offset+=length;
      return <g key={i} transform={`translate(${start})`}>
        <path d="M0 -9V10M-5 5L5 -5"/>
        {length>0 && <text x={length/2} y="-7">{(length/50).toFixed(2)}</text>}
      </g>;
    })}
  </g>;
}

const columns=[150,370,530,750], rows=[80,225,480];

function Axes({elevation=false}:{elevation?:boolean}) {
  return <g strokeWidth=".9">
    {columns.map((x,i)=><g key={x} transform={`translate(${x} ${elevation?13:-32})`}>
      <circle r="14" fill={paper}/><text y="5">{'ABCD'[i]}</text>
      <path opacity=".6" strokeDasharray="15 4 2 4" d={elevation?"M0 14V475":"M0 14V636"}/>
    </g>)}
    {!elevation && rows.map((y,i)=><g key={y} transform={`translate(34 ${y})`}>
      <circle r="14" fill={paper}/><text y="5">{i+1}</text>
      <path opacity=".6" strokeDasharray="15 4 2 4" d="M14 0H820"/>
    </g>)}
  </g>;
}

function Level({x,y,value}:{x:number;y:number;value:string}){
  return <g transform={`translate(${x} ${y})`} strokeWidth="1">
    <circle r="6" fill={paper}/>
    <path fill={ink} d="M0 0v-6a6 6 0 0 1 6 6ZM0 0v6a6 6 0 0 1-6-6Z"/>
    <path d="M-10 0H10M0-10V10"/>
    <text fontSize="11" textAnchor="start" x="13" y="4">NPT {value}</text>
  </g>;
}

function SheetKey({title,y}:{title:string;y:number}){
  return <g transform={`translate(150 ${y})`}>
    <text textAnchor="start" fontSize="21" x="0" y="-9">{title}</text>
    <path strokeWidth="1.5" d="M0 0H600"/>
    <text textAnchor="start" fontSize="12" x="0" y="19" letterSpacing="1.4">CASA PATIO · ARQUITECTURA</text>
    <g transform="translate(400 -15)" fontSize="11">
      <path fill={paper} d="M0 0h200v6H0Z"/><path fill={ink} d="M0 0h50v6H0ZM100 0h50v6h-50Z"/>
      {[0,1,2,3,4].map(n=><text key={n} x={n*50} y="-6">{n}{n===4?" m":""}</text>)}
      <text x="200" y="34" textAnchor="end">Escala gráfica · Metros</text>
    </g>
  </g>;
}

function Leader({points,x,y,label,right=false}:{points:string;x:number;y:number;label:string;right?:boolean}){
  return <g strokeWidth=".85">
    <polyline points={points}/>
    <text x={x} y={y-6} textAnchor={right?"end":"start"} fontSize="13">{label}</text>
  </g>;
}

function PlanTree(){
  const crown = `M8 68L10 61 7 59 9 51 14 55 18 52 13 47 19 45 12 42 17 38 24 42
    20 36 24 35 19 31 27 30 31 35 35 33 30 26 38 27 41 23 47 24 50 21 55 22
    59 17 58 22 66 20 72 23 67 26 63 25 57 30 62 31 54 36 58 39 54 45 64 41
    67 36 72 39 69 43 75 48 80 44 77 40 83 36 88 39 86 33 92 30 99 31
    97 37 103 32 104 38 109 34 108 42 114 45 109 46 114 52 119 53 117 57 122 61
    116 60 114 65 119 68 117 72 122 76 119 81 121 84 114 83 111 89 107 86
    104 90 109 95 102 96 104 100 95 99 90 96 84 100 89 105 85 109 78 104
    75 109 70 106 65 111 59 109 52 111 49 107 43 109 46 103 39 101 40 96
    34 99 32 95 38 92 34 88 29 91 28 98 23 96 20 101 17 96 19 91 14 93
    12 86 8 87 10 78 15 73 20 75 24 71 19 67 15 70 13 66Z`;
  return <g transform="translate(208 540)">
    <g transform="scale(.73) translate(-65 -65)" strokeWidth="1.4" strokeLinejoin="round">
      <g fill={ink} stroke="none">
        <path d={crown} transform="translate(14 -8)" opacity=".13"/>
        <path d={crown} transform="translate(8 -5)" opacity=".25"/>
      </g>
      <path d={crown} fill={paper}/>
      <path d="M58 18L64 11 73 12 81 18 78 26 73 30 82 31 89 27 99 31
        92 30 86 33 88 39 83 36 77 40 80 44 75 48 69 43 72 39 67 36 64 41
        54 45 58 39 54 36 62 31 57 30 63 25 67 26 72 23 66 20 58 22Z" fill={ink} opacity=".68"/>
      <path d="M27 51L33 46 37 43 38 47 43 46 41 51 35 50 31 53Z" fill={paper}/>
      <path d="M78 90L82 82 87 84 91 80 92 85 97 86 93 90 96 93 89 92 84 95 85 90Z"
        fill={ink} fillOpacity=".55"/>
      <circle r="1.6" cx="64" cy="66" fill={ink} stroke="none"/>
    </g>
  </g>;
}

function Plan(){
  return <>
    <Axes/>
    <Dimension x={150} y={2} parts={[600]}/>
    <Dimension x={150} y={29} parts={[220,160,220]}/>
    <Dimension x={150} y={56} parts={[45,130,45,55,50,55,40,130,50]}/>
    <Dimension x={73} y={480} parts={[400]} vertical/>
    <Dimension x={110} y={480} parts={[255,145]} vertical/>
    <Dimension x={793} y={480} parts={[200,55,145]} vertical/>
    <Dimension x={836} y={480} parts={[400]} vertical/>
    <Dimension x={150} y={607} parts={[220,80,48,252]}/>
    <path opacity=".6" strokeWidth=".8" d="M195 47V80M325 47V80M425 47V80M475 47V80M570 47V80M700 47V80M750 280H804M450 568V616M498 568V616M150 569V616M370 569V616M750 569V616"/>
    <path fill={paper} d="M150 80H750V480H150Z"/>
    <g strokeWidth=".65" opacity=".23">
      {repeat(19).map(i=><path key={i} d={`M${180+i*30} 80V480`}/>)}
      {repeat(13).map(i=><path key={i} d={`M150 ${110+i*30}H750`}/>)}
    </g>
    <g fill={paper} strokeWidth="1">
      <path d="M150 480H750V535H630V566H370V535H150Z"/>
      <path d="M370 544H630M370 555H630M150 535H365V565H150ZM635 535H750V565H635Z"/>
      <rect x="173" y="102" width="108" height="84" rx="4"/>
      <path d="M201 102V186M211 102V186M178 108h16v32h-16zM178 147h16v32h-16z"/>
      <path d="M380 90h60v72h-60zM380 90l60 72M440 90l-60 72M485 90h35v77h-35z"/>
      <ellipse cx="502" cy="126" rx="10" ry="19"/>
      <path d="M449 92h27v27a13.5 13.5 0 0 1-27 0ZM449 102h27"/>
      <path d="M541 92H737V211H707V122H541Z"/>
      <rect x="586" y="97" width="42" height="20" rx="3"/>
      <path d="M607 97v20M555 151h41v43h-41zM555 158h41"/>
      {[715,729].map(x=>[154,176].map(y=><circle key={y} cx={x} cy={y} r="5"/>))}
      <path d="M181 238H246V416H181ZM214 401V251l-6 9m6-9 6 9"/>
      {repeat(15).map(i=><path key={i} d={`M181 ${249+i*11}h65`}/>)}
      <path d="M188 427h52M548 264h165v66H548zM548 264h165v16H548zM602 280v50M658 280v50M559 280v50M702 280v50"/>
      <rect x="579" y="366" width="96" height="34" rx="4"/>
      <circle cx="592" cy="382" r="7"/>
      <path d="M615 374h24v15h-24zM542 231h110v14H542Z"/>
      <rect x="405" y="276" width="72" height="42" rx="5"/>
      {[411,451].map(x=><path key={x} d={`M${x} 276v-16h20v16m-20 42v15h20v-15`}/>)}
    </g>
    {/* Cut walls, lintel projections and openings use separate pen weights. */}
    <g strokeWidth="2.3" fill={pale}>
      <path d="M145 75H195V85H155V475H252V485H145ZM325 75H425V85H374V221H418V229H374V385H366V229H352V221H366V85H325Z"/>
      <path d="M475 75H570V85H534V221H669V229H461V221H526V85H475ZM700 75H755V280H745V229H716V221H745V85H700Z"/>
      <path d="M155 221H306V229H155ZM366 433H374V475H450V485H343V475H366Z"/>
    </g>
    <g strokeWidth="1.4">
      {[[195,130],[425,50],[570,130]].map(([x,length])=><g key={x} transform={`translate(${x} 80)`}>
        <rect y="-4" width={length} height="8"/><path d={`M0 0h${length}M${length/2} -5v10`}/>
      </g>)}
      <path d="M498 475H745V280H752V482H498ZM498 479H749V280M252 478h91v5h-91Z"/>
      {repeat(5).map(i=><path key={i} strokeWidth="3" d={`M${500+62*i} 473v10`}/>)}
      {repeat(3).map(i=><path key={i} strokeWidth="3" d={`M744 ${280+66*i}h10`}/>)}
      {repeat(13).map(i=><path key={i} strokeWidth="3" d={`M${376+i*5.5} 480v12`}/>)}
      <path d="M450 480v-48h2v48M352 225v-46h-2v46M461 225v-43h-2v43M716 225v46h2v-46M370 433h48v-2h-48"/>
      <path strokeWidth=".8" d="M450 432a48 48 0 0 1 48 48M352 179a46 46 0 0 0-46 46M461 182a43 43 0 0 0-43 43M716 271a47 47 0 0 1-47-46M418 433a48 48 0 0 0-48-48"/>
    </g>
    <g strokeDasharray="7 4" strokeWidth=".9">
      <path d="M134 69H766V512H134ZM390 519H772V233H757"/>
      <path d="M181 323V238H246V304"/>
    </g>
    <g fontSize="9">
      {repeat(16).map(i=><text key={i} x="193" y={413-i*11}>{i+1}</text>)}
      <path fill={paper} d="M174 327l33-11 5 6 4-14 5 6 31-11v4l-31 11-5-6-4 14-5-6-33 11Z"/>
    </g>
    <Level x={512} y={411} value="±0.00"/>
    <Level x={542} y={498} value="±0.00"/>
    <Level x={649} y={584} value="−0.47"/>
    <path d="M474 561V535l-5 8m5-8 5 8"/>
    <g fontSize="14" fontWeight="500">
      <text x="246" y="210">Dormitorio</text><text x="410" y="191">Baño</text>
      <text x="647" y="179">Cocina</text><text x="442" y="370">Comedor</text>
      <text x="649" y="435">Sala</text><text x="474" y="502">Ingreso</text>
      <text x="214" y="449">Sube</text>
    </g>
    <g opacity=".76" strokeWidth=".8">
      {repeat(12).map(i=><g key={i} transform={`translate(${i<8?165+i*26:650+(i-8)*27} 550) rotate(${i*39})`}>
        {repeat(8).map(a=><path key={a} transform={`rotate(${a*45})`} d="M0 0Q-4-8 0-13Q4-8 0 0Z"/>)}
      </g>)}
    </g>
    <PlanTree/>
    <g strokeWidth="1.6">
      <path strokeDasharray="24 5 3 5" d="M0 350H43M122 350H767M852 350H890"/>
      {[0,890].map(x=><g key={x} transform={`translate(${x} 350)`}>
        <path fill={ink} d="M-22 0L0-30 22 0Z"/><circle r="18" fill={paper}/>
        <path d="M-18 0H18"/><text fontSize="13" y="-3">A</text><text fontSize="10" y="11">A–03</text>
      </g>)}
    </g>
    <g transform="translate(918 90)"><text y="-31">N</text><circle r="22"/><path fill={ink} d="M0-18 7 13 0 7-7 13Z"/></g>
    <Leader points="185,256 126,256 5,174 -112,174" label="Escalera" x={-112} y={174}/>
    <Leader points="149,409 30,409 -4,445 -112,445" label="Muro exterior" x={-112} y={445}/>
    <Leader points="134,516 30,516 -4,550 -112,550" label="Proy. de losa" x={-112} y={550}/>
    <Leader points="750,302 844,302 891,222 1020,222" label="Vidrio de piso a techo" x={1020} y={222} right/>
    <Leader points="673,538 828,538 860,481 1020,481" label="Jardinera" x={1020} y={481} right/>
    <SheetKey title="Planta principal · Nivel 01" y={661}/>
  </>;
}

function VerticalView({cut,hatch}:{cut:boolean;hatch:string}){
  return <>
    <Axes elevation/>
    <Dimension x={150} y={63} parts={[220,160,220]}/>
    <Dimension x={150} y={97} parts={cut?[220,380]:[116,104,80,48,252]}/>
    <Dimension x={103} y={445} parts={[160,160] } vertical/>
    {!cut && <path d="M266 87V125M450 87V125M498 87V125" strokeDasharray="8 5" opacity=".48"/>}
    <path d="M60 468H840" strokeWidth="2"/>
    <path d="M69 469H831V486H69Z" fill={hatch}/>
    {[125,285,445].map((y,i)=><g key={y} transform={`translate(0 ${y})`}>
      <path d="M115 0H905" strokeDasharray="12 4 2 4" opacity=".65"/>
      <path d="M824 0l-7-11h14Z" fill={accent} stroke={accent}/>
      <text x="860" y="-7">{["+6.40","+3.20","±0.00"][i]}</text>
      <text x="858" y="19" opacity=".8">{["Cubierta","Nivel 02","Nivel 01"][i]}</text>
    </g>)}
    <path fill={paper} d="M150 125H750V445H150Z"/>
    {[125,285].map((y,i)=><g key={y} transform={`translate(0 ${y})`}>
      <path d="M134 0H766V14H134Z" strokeWidth="2" fill={cut?hatch:pale}/>
      {cut ? <>
        <path strokeWidth="3" fill={hatch} d="M150 14h10v146h-10ZM366 14h8v146h-8ZM740 14h10v146h-10Z"/>
        <path d="M285 160V50h53v110M292 109h9M413 160V50h50v110M455 104h-8M502 14v39M490 60a12 7 0 0 1 24 0Z"/>
        <path d="M524 160v-20h180v20M538 140V45h150v95" fill={pale}/>
        {repeat(7).map(j=><path key={j} d={`M${543+j*7} 45v95`}/>)}
        <path d="M600 61h77v50h-77Z" fill={paper}/>
        {i===0 ? <>
          <path fill={paper} strokeWidth="2" d="M547 160v-57h9v27h117v30ZM684 160v-23h26v23Z"/>
          <path fill={pale} d="M556 130l4-15 39 5 5 10M556 131h119v14H556Z"/>
          <path d="M697 137v-14m-10 0 4-14h12l4 14Z"/>
          <text x="218" y="82">Distribuidor</text>
        </> : <>
          <path fill={pale} strokeWidth="2" d="M526 160v-31h9v-15h130v15h9v31Z"/>
          <path d="M535 129h130v11H535ZM578 129v-15M621 129v-15M549 160v-15h100v15"/>
          <path strokeWidth="2" fill={paper} d="M176 0h80v60h-80Z"/>
          {repeat(16).map(j=><path key={j} d={`M182 ${10+j*10}h68`}/>)}
          <path d="M179 159V-45M253 159V-45M179-45h74" strokeWidth="2"/>
        </>}
      </> : <>
        <path d="M150 14h116v146H150ZM150 88h116M208 14v146" fill={pale}/>
        <path d="M266 14h484v146H266Z" fill="var(--selected)"/>
        <path strokeWidth="3" d="M266 14v146M370 14v146M749 14v146M266 19H750M266 156H750"/>
        <path d="M312 14v146M530 14v146M590 14v146M650 14v146M710 14v146" strokeWidth="2"/>
        <path d="M547 74l24-29m-18 32 15-18M664 108l27-34m-20 34 19-23" opacity=".48"/>
        {repeat(13).map(j=><path key={j} strokeWidth="3" d={`M${376+j*5.5} 14v146`}/>)}
        {i===1?<path fill={pale} d="M450 14h48v146h-48ZM488 63v56" strokeWidth="2"/>:
          <path d="M390 160v-50H810v50ZM460 110v50M530 110v50M600 110v50M670 110v50M740 110v50" fill="var(--selected)" strokeWidth="2"/>}
      </>}
    </g>)}
    <path d="M140 445H760V468H140Z" fill={cut?hatch:pale} strokeWidth="2"/>
    {!cut && <>
      <path d="M370 445h260v23H370ZM370 453h260M370 461h260M750 285h60v14h-60Z" fill={paper}/>
      <g strokeOpacity=".75" strokeLinecap="round">
        <path d="M205 376C159 376 136 352 140 316C143 277 171 247 205 247C243 247 270 283 270 320C270 355 245 376 205 376Z" fill={paper}/>
        <path d="M205 450V302M205 354L177 323M205 335L230 307" strokeWidth="1.8"/>
      </g>
      {repeat(15).map(i=><path key={i} transform={`translate(${i<10?105+i*26:650+(i-10)*25} 451) scale(1 ${.6+i%4*.15})`} d="M0 0q-7-22-15-25Q0-17 0 0Q1-25 6-35Q6-22 0 0Q8-17 16-17Q7-10 0 0Z" fill={paper}/>)}
      <path d="M90 450h270v18H90ZM636 450H807v18H636Z" fill={pale}/>
    </>}
    {cut ? <>
      <Leader points="160,181 85,161 18,161" label="Muro" x={18} y={161}/>
      <Leader points="246,357 135,394 18,394" label="Escalera" x={18} y={394}/>
      <Leader points="733,136 796,176 921,176" label="Losa de cubierta" x={921} y={176} right/>
      <Leader points="713,301 795,349 922,349" label="Cielo raso" x={922} y={349} right/>
      <g strokeWidth=".8" strokeDasharray="9 4">
        <path d="M450 126V445M530 125V445M180 241V131M253 241V131"/>
      </g>
      <path d="M158 442H366M374 442H741M374 281H741M251 281H366M160 145H366M374 145H741M374 305H741" strokeWidth="1"/>
      <path d="M181 242H250M198 242V281M218 242V281M238 242V281" strokeWidth="1.2"/>
      <path d="M139 468v15h35v-15M350 468v15h42v-15M726 468v15h35v-15" strokeWidth="2.4" fill={hatch}/>
    </> : <>
      <Leader points="805,247 850,205 921,205" label="Baranda" x={921} y={205} right/>
      <Leader points="750,363 840,346 921,346" label="Vidrio" x={921} y={346} right/>
      <Leader points="428,408 397,511 257,511" label="Celosía de roble" x={257} y={511}/>
    </>}
    <SheetKey title={cut?"Corte A–A · A–03":"Alzado sur · A–02"} y={578}/>
    <Dimension x={150} y={536} parts={[600]}/>
  </>;
}

export default function StudioDrawing({view}:{view:string}){
  const id=useId();
  return <svg viewBox={view==="Planta"?"-130 -55 1170 750":"10 -10 930 630"} className="bim-plan" aria-label={view+" de Casa Patio"} role="img">
    <defs>
      <pattern id={id} width="6" height="6" patternUnits="userSpaceOnUse">
        <path stroke={ink} opacity=".55" d="M0 6L6 0"/>
      </pattern>
    </defs>
    <g fill="none" stroke={ink} strokeWidth="1.25" strokeLinejoin="round" textAnchor="middle" fontSize="15">
      {view==="Planta"?<Plan/>:<VerticalView cut={view==="Corte"} hatch={`url(#${id})`}/>}
    </g>
  </svg>;
}
