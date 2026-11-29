// WebGIS GIS AI - run with: python -m http.server 5500
const PATHS = {
  ortho: "../data/raster/orthophoto_preview.png",
  classification: "../data/raster/classification_preview.png",
  classificationStats: "../data/raster/classification_stats.json",
  yolo: "../data/spatial_output/detections.geojson"
};
const BOUNDS = L.latLngBounds(
  [41.22306962931404, -81.70803475371355],
  [41.22930139232507, -81.70131519354833]
);
const $ = id => document.getElementById(id);
const map = L.map("map", {preferCanvas:true, zoomSnap:0.25});
map.fitBounds(BOUNDS, {padding:[20,20]});

const base = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom:19,
  attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

let orthoLayer, classLayer, yoloLayer, selectedLayer;
let features = [];

function esc(v) {
  return String(v ?? "—").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function props(f) { return f.properties || {}; }
function conf(p) {
  const n = Number(p.confidence ?? p.conf ?? p.score);
  return Number.isFinite(n) ? n : null;
}
function pct(n) { return n === null ? "N/A" : (n*100).toFixed(1)+"%"; }
function areaLabel(m2, ha) {
  const fmt = new Intl.NumberFormat("vi-VN", {maximumFractionDigits: 1});
  return `${fmt.format(m2)} m² · ${fmt.format(ha)} ha`;
}
async function loadClassificationStats() {
  try {
    const r = await fetch(PATHS.classificationStats);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const stats = await r.json();
    $("vegetation-area").textContent = areaLabel(stats.vegetation.area_m2, stats.vegetation.area_ha);
    $("vegetation-share").textContent = `${stats.vegetation.percent.toFixed(1)}% tổng diện tích`;
    $("soil-area").textContent = areaLabel(stats.soil.area_m2, stats.soil.area_ha);
    $("soil-share").textContent = `${stats.soil.percent.toFixed(1)}% tổng diện tích`;
    $("other-area").textContent = areaLabel(stats.other.area_m2, stats.other.area_ha);
    $("other-share").textContent = `${stats.other.percent.toFixed(1)}% tổng diện tích`;
    $("total-area").textContent = areaLabel(stats.total.area_m2, stats.total.area_ha);
  } catch (error) {
    console.error("Classification stats:", error);
    $("vegetation-area").textContent = "Chưa có số liệu";
    $("soil-area").textContent = "Chưa có số liệu";
    $("other-area").textContent = "Chưa có số liệu";
    $("total-area").textContent = "Chạy lại spectral_analysis.py";
    $("vegetation-share").textContent = "";
    $("soil-share").textContent = "";
    $("other-share").textContent = "";
  }
}
function label(f,i) {
  const p=props(f); return p.label ?? p.class_name ?? p.name ?? p.class ?? `Đối tượng ${p.id ?? i+1}`;
}
function idOf(f,i) { const p=props(f); return p.id ?? p.object_id ?? i+1; }
function style(f, active=false) {
  return {color:active?"#075985":"#e05b32",weight:active?4:2,
    fillColor:active?"#38bdf8":"#fb923c",fillOpacity:active?.38:.16};
}
function showDetails(f,i) {
  const p=props(f), c=conf(p);
  $("detail-title").textContent=`${label(f,i)} · #${idOf(f,i)}`;
  const rows=[["Nhãn",label(f,i)],["ID",idOf(f,i)],["Confidence",pct(c)],
    ["Kinh độ",p.longitude ?? p.lon],["Vĩ độ",p.latitude ?? p.lat],
    ["Pixel X",p.pixel_x],["Pixel Y",p.pixel_y]];
  $("detail-content").innerHTML=rows.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("");
  $("details").showModal();
}
function select(f,layer,i) {
  if(selectedLayer) selectedLayer.setStyle(style(selectedLayer.feature));
  selectedLayer=layer; layer.setStyle(style(f,true));
  document.querySelectorAll(".object").forEach(el=>el.classList.toggle("active",el.dataset.id===String(idOf(f,i))));
  if(layer.getBounds) map.fitBounds(layer.getBounds(),{maxZoom:19,padding:[25,25]});
  showDetails(f,i);
}
async function loadYolo() {
  const r=await fetch(PATHS.yolo);
  if(!r.ok) throw new Error(`GeoJSON HTTP ${r.status}`);
  const data=await r.json();
  features=Array.isArray(data.features)?data.features:[];
  yoloLayer=L.geoJSON(data,{
    style:f=>style(f),
    pointToLayer:(f,ll)=>L.circleMarker(ll,{radius:7,color:"#c2410c",weight:2,fillColor:"#fb923c",fillOpacity:.85}),
    onEachFeature:(f,layer)=>{
      const i=features.indexOf(f), p=props(f);
      layer.bindPopup(`<b>${esc(label(f,i))}</b><br>ID: ${esc(idOf(f,i))}<br>Confidence: ${pct(conf(p))}`);
      layer.on("click",()=>select(f,layer,i));
    }
  }).addTo(map);
  $("count").textContent=features.length;
  const cs=features.map(f=>conf(props(f))).filter(v=>v!==null);
  $("confidence").textContent=pct(cs.length?cs.reduce((a,b)=>a+b,0)/cs.length:null);
  $("objects").replaceChildren();
  if(!features.length) $("objects").textContent="GeoJSON không có đối tượng.";
  features.forEach((f,i)=>{
    const p=props(f), b=document.createElement("button");
    b.className="object"; b.dataset.id=idOf(f,i);
    const coord=(p.latitude!=null&&p.longitude!=null)?`${Number(p.latitude).toFixed(5)}, ${Number(p.longitude).toFixed(5)}`:"Chọn để xem vị trí";
    b.innerHTML=`<span class="num">${i+1}</span><span><b>${esc(label(f,i))}</b><small>${esc(coord)}</small></span><em>${pct(conf(p))}</em>`;
    b.onclick=()=>{const layer=yoloLayer.getLayers().find(x=>x.feature===f);if(layer)select(f,layer,i);};
    $("objects").appendChild(b);
  });
}
async function loadOrtho() {
  await new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>{
      orthoLayer=L.imageOverlay(image,BOUNDS,{opacity:1,interactive:false});
      orthoLayer.addTo(map);
      resolve();
    };
    image.onerror=()=>reject(new Error(`Could not load orthophoto preview: ${PATHS.ortho}`));
    image.src=PATHS.ortho;
  });
}
async function loadClass() {
  await new Promise((resolve,reject)=>{
    const image=new Image();
    image.onload=()=>{
      classLayer=L.imageOverlay(image,BOUNDS,{
        opacity:Number($("opacity").value)/100,
        interactive:false
      });
      resolve();
    };
    image.onerror=()=>reject(new Error(`Could not load classification preview: ${PATHS.classification}`));
    image.src=PATHS.classification;
  });
}
function bindControls() {
  $("toggle-base").onchange=e=>e.target.checked?base.addTo(map):map.removeLayer(base);
  $("toggle-ortho").onchange=e=>{if(orthoLayer)(e.target.checked?orthoLayer.addTo(map):map.removeLayer(orthoLayer));};
  $("toggle-class").onchange=async e=>{
    if(!e.target.checked){if(classLayer)map.removeLayer(classLayer);return;}
    e.target.disabled=true;
    try{
      if(!classLayer)await loadClass();
      classLayer.setOpacity(Number($("opacity").value)/100);
      classLayer.addTo(map);
    }catch(error){
      console.error("Classification:",error);
      e.target.checked=false;
      $("map-message").textContent="Classification: lỗi tải";
    }finally{e.target.disabled=false;}
  };
  $("toggle-yolo").onchange=e=>{if(yoloLayer)(e.target.checked?yoloLayer.addTo(map):map.removeLayer(yoloLayer));};
  $("opacity").oninput=e=>{
    $("opacity-value").textContent=e.target.value+"%";
    if(classLayer) classLayer.setOpacity(Number(e.target.value)/100);
  };
  $("fit-area").onclick=()=>map.fitBounds(BOUNDS,{padding:[20,20]});
  $("fit-yolo").onclick=()=>{if(yoloLayer&&yoloLayer.getLayers().length)map.fitBounds(yoloLayer.getBounds(),{maxZoom:18,padding:[25,25]});};
  $("clear").onclick=()=>{
    if(selectedLayer)selectedLayer.setStyle(style(selectedLayer.feature));
    selectedLayer=null;
    document.querySelectorAll(".object").forEach(el=>el.classList.remove("active"));
  };
}
async function init() {
  bindControls();
  loadClassificationStats();
  const results=await Promise.allSettled([loadOrtho(),loadYolo()]);
  const ok=results.map(r=>r.status==="fulfilled");
  if(!ok[0]) {console.error("Orthophoto:",results[0].reason);$("toggle-ortho").checked=false;}
  if(!ok[1]) {console.error("YOLO:",results[1].reason);$("objects").textContent="Lỗi tải GeoJSON: "+results[1].reason;}
  if(ok[0]&&$("toggle-ortho").checked)orthoLayer.addTo(map);
  if(ok[1]&&$("toggle-yolo").checked)yoloLayer.addTo(map);
  const failed=ok.some(v=>!v);
  $("status").textContent=failed?"● Một số dữ liệu chưa tải được":"● Dữ liệu đã tải thành công";
  $("status").className=failed?"warning":"success";
  $("map-message").textContent=[
    ok[0]?"Orthophoto: OK":"Orthophoto: lỗi",
    "Classification: bật công tắc để tải",
    ok[1]?"YOLO: OK":"YOLO: lỗi"
  ].join(" · ");
  map.invalidateSize();
  map.fitBounds(BOUNDS,{padding:[20,20]});
}
init();
