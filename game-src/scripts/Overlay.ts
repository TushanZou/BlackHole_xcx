import {
  Camera, Canvas, Color, Graphics, Label, Layers, Node, RenderTexture, Sprite,
  SpriteFrame, UITransform, director, view,
} from 'cc';
import type { World } from './World';
import { clamp, MAX_DIAMETER } from './World';
import { MAP_CHOICES } from './ThemeMaps';

const ink = new Color(24, 40, 44, 248);
const white = new Color(255, 246, 227, 255);
const mint = new Color(172, 235, 200, 255);
const dim = new Color(186, 201, 185, 255);
const amber = new Color(248, 211, 147, 255);
const overlayColor = new Color(20, 32, 37, 142);
const trackColor = new Color(66, 88, 86);
const uiLayer = Layers.Enum.UI_2D;
const SCENE_PIXEL_BUDGET = 900_000;

class Panel {
  readonly node: Node;
  readonly labels = new Map<string, Label>();
  private readonly paint: Graphics;

  constructor(parent: Node, name: string) {
    this.node = new Node(name);
    this.node.layer = uiLayer;
    parent.addChild(this.node);
    this.node.addComponent(UITransform);
    this.paint = this.node.addComponent(Graphics);
  }

  place(x: number, y: number, width: number, height: number, fill = ink, radius = 16) {
    this.node.setPosition(x, y, 0);
    this.node.getComponent(UITransform)!.setContentSize(width, height);
    this.paint.clear();
    this.paint.fillColor = fill;
    this.paint.roundRect(-width/2,-height/2,width,height,radius);
    this.paint.fill();
  }

  label(id: string, text: string, x: number, y: number, size: number, color = white, bold = false) {
    let label = this.labels.get(id);
    if (!label) {
      const node = new Node(id);
      node.layer = uiLayer;
      this.node.addChild(node);
      label = node.addComponent(Label);
      label.useSystemFont = true;
      label.fontFamily = 'sans-serif';
      label.isBold = bold;
      this.labels.set(id, label);
    }
    if (label.node.position.x !== x || label.node.position.y !== y) label.node.setPosition(x, y, 0);
    if (label.string !== text) label.string = text;
    if (label.fontSize !== size) {
      label.fontSize = size;
      label.lineHeight = Math.ceil(size * 1.18);
    }
    label.color = color;
  }

}

type Actions = {
  pause: () => void; resume: () => void; reset: () => void; sound: () => void;
  probe: () => void; stress: () => void; map: (id: string) => void;
};

export class Overlay {
  private readonly node: Node;
  private readonly canvas: Canvas;
  private readonly camera: Camera;
  private readonly stats: Panel;
  private readonly progress: Panel;
  private readonly notice: Panel;
  private readonly probeBadge: Panel;
  private readonly stressBadge: Panel;
  private readonly shade: Panel;
  private readonly dialog: Panel;
  private readonly probeReport: Panel;
  private readonly mapBadge: Panel;
  private readonly mapDialog: Panel;
  private readonly mapCards: Panel[];
  private readonly track: Graphics;
  private readonly gauge: Graphics;
  private sceneImage?: Sprite;
  private sceneFrame?: SpriteFrame;
  private sceneTexture?: RenderTexture;
  private pixelWidth = 0;
  private pixelHeight = 0;
  private scenePixelBudget = SCENE_PIXEL_BUDGET;
  private width = 0;
  private height = 0;
  private edge = 0;
  private barWidth = 0;
  private lastPercent = -1;
  private viewState = '';
  private probeStatus = '';
  private probeRows: string[] = [];
  private probeTitle = '卡顿诊断结果';
  private selectedMap = MAP_CHOICES[0];
  private choosingMap = false;
  private mapCardWidth = 0;
  private mapCardHeight = 0;
  private mapDialogHeight = 0;

  constructor(parent: Node, private cityCamera: Camera, private readonly actions: Actions) {
    const root = this.node = new Node('游戏界面');
    root.layer = uiLayer;
    parent.addChild(root);
    root.addComponent(UITransform);
    this.canvas = root.addComponent(Canvas);
    const eye = new Node('界面镜头');
    eye.layer = uiLayer;
    root.addChild(eye);
    eye.setPosition(0, 0, 1000);
    this.camera = eye.addComponent(Camera);
    this.camera.projection = Camera.ProjectionType.ORTHO;
    this.camera.clearFlags = Camera.ClearFlag.DEPTH_ONLY;
    this.camera.visibility = uiLayer;
    this.camera.near = 1;
    this.camera.far = 2000;
    this.camera.priority = 10;
    this.canvas.cameraComponent = this.camera;
    this.canvas.alignCanvasWithScreen = true;
    this.stats = new Panel(root, '计时与分数');
    this.progress = new Panel(root, '成长与尺寸');
    const track = new Node('进度条背景');
    track.layer = uiLayer;
    this.progress.node.addChild(track);
    this.track = track.addComponent(Graphics);
    const fill = new Node('成长进度');
    fill.layer = uiLayer;
    this.progress.node.addChild(fill);
    this.gauge = fill.addComponent(Graphics);
    this.notice = new Panel(root, '操作提示');
    this.probeBadge = new Panel(root, '卡顿诊断入口与提示');
    this.stressBadge = new Panel(root, '压力测试入口');
    this.mapBadge = new Panel(root, '地图入口');
    this.shade = new Panel(root, '结算遮罩');
    this.dialog = new Panel(root, '暂停与结算');
    this.probeReport = new Panel(root, '卡顿诊断结果');
    this.mapDialog = new Panel(root, '地图选择');
    this.mapCards = MAP_CHOICES.map(map => new Panel(this.mapDialog.node, map.name));
  }

  get mapPickerOpen() { return this.choosingMap; }
  closeMapPicker() { this.choosingMap = false; }

  setMap(id: string, camera: Camera) {
    this.selectedMap = MAP_CHOICES.find(map => map.id === id) ?? MAP_CHOICES[0];
    if (this.cityCamera !== camera) {
      this.cityCamera.targetTexture = null;
      this.cityCamera = camera;
      if (this.width && this.height) this.sizeCityTarget(this.width, this.height);
    }
    this.closeMapPicker();
    this.viewState = '';
  }

  private openMapPicker = () => {
    this.choosingMap = true;
    this.layoutMapPicker();
  };

  private layoutMapPicker() {
    const width = Math.min(370, this.width - 24);
    this.mapDialogHeight = Math.min(508, this.height - 70);
    this.mapCardWidth = (width-40)*.5;
    this.mapCardHeight = (this.mapDialogHeight-116)/6;
    this.mapDialog.place(0,0,width,this.mapDialogHeight,ink,24);
    this.mapDialog.label('title','选择地图',-(width-130)/2,this.mapDialogHeight/2-31,22,white,true);
    this.mapDialog.label('close','关闭',(width-72)/2,this.mapDialogHeight/2-31,15,dim);
    for (const [index, map] of MAP_CHOICES.entries()) {
      const panel = this.mapCards[index];
      const active = this.selectedMap.id === map.id;
      const x = (index%2 ? 1 : -1) * (this.mapCardWidth+8)/2;
      const y = this.mapDialogHeight/2 - 63 - (Math.floor(index/2)+.5)*this.mapCardHeight;
      const accent = Color.fromHEX(new Color(), map.accent);
      panel.place(x,y,this.mapCardWidth,this.mapCardHeight-7,
        active ? new Color(65,104,92,255) : new Color(38,61,65,255),12);
      panel.label('name',map.name,0,8,16,accent,true);
      panel.label('detail',map.detail,0,-12,11,white);
    }
  }

  setProbeStatus(text: string) { this.probeStatus = text; }
  showProbeReport(rows: string[], title = '卡顿诊断结果') {
    this.probeRows = rows;
    this.probeTitle = title;
  }
  private closeProbeReport = () => {
    this.probeRows = [];
    this.actions.resume();
  };

  get scenePixels() {
    const target = this.cityCamera.targetTexture;
    return target ? target.width * target.height : this.pixelWidth * this.pixelHeight;
  }

  setScenePixelBudget(budget?: number) {
    this.scenePixelBudget = budget ?? SCENE_PIXEL_BUDGET;
    if (this.width && this.height) this.sizeCityTarget(this.width, this.height);
  }

  private sizeCityTarget(width: number, height: number) {
    const scale = Math.min(1, Math.sqrt(this.scenePixelBudget / (this.pixelWidth * this.pixelHeight)),
      2048 / Math.max(this.pixelWidth, this.pixelHeight));
    if (scale >= 1) {
      if (this.sceneImage) this.sceneImage.node.active = false;
      this.cityCamera.targetTexture = null;
      this.camera.clearFlags = Camera.ClearFlag.DEPTH_ONLY;
      return;
    }

    const pixelWidth = Math.max(1, Math.floor(this.pixelWidth * scale));
    const pixelHeight = Math.max(1, Math.floor(this.pixelHeight * scale));
    if (!this.sceneImage) {
      const node = new Node('城市画面');
      node.layer = uiLayer;
      this.node.insertChild(node, 0);
      this.sceneImage = node.addComponent(Sprite);
      this.sceneImage.sizeMode = Sprite.SizeMode.CUSTOM;
    }
    if (!this.sceneTexture || this.sceneTexture.width !== pixelWidth || this.sceneTexture.height !== pixelHeight) {
      const oldFrame = this.sceneFrame;
      const texture = this.sceneTexture ?? new RenderTexture();
      if (this.sceneTexture) texture.resize(pixelWidth, pixelHeight);
      else texture.reset({ width: pixelWidth, height: pixelHeight });
      this.sceneTexture = texture;
      this.sceneFrame = new SpriteFrame();
      this.sceneFrame.texture = texture;
      this.sceneImage.spriteFrame = this.sceneFrame;
      oldFrame?.destroy();
    }
    this.sceneImage.node.active = true;
    this.sceneImage.node.getComponent(UITransform)!.setContentSize(width, height);
    this.cityCamera.targetTexture = this.sceneTexture;
    this.camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
  }

  private layout() {
    const size = view.getVisibleSize();
    const window = director.root?.mainWindow;
    const pixelWidth = window?.width ?? size.width;
    const pixelHeight = window?.height ?? size.height;
    if (this.width === size.width && this.height === size.height &&
        this.pixelWidth === pixelWidth && this.pixelHeight === pixelHeight) return false;
    const { width, height } = size;
    this.pixelWidth = pixelWidth;
    this.pixelHeight = pixelHeight;
    this.sizeCityTarget(width, height);
    this.width = width;
    this.height = height;
    const widthCard = Math.min(366, width - 32);
    const capsule = (globalThis as typeof globalThis & {
      wx?: { getMenuButtonBoundingClientRect?: () => {bottom: number}; getWindowInfo?: () => {windowHeight: number} };
    }).wx;
    this.edge = 18;
    if (capsule?.getMenuButtonBoundingClientRect && capsule.getWindowInfo) {
      this.edge = Math.max(this.edge,
        capsule.getMenuButtonBoundingClientRect().bottom * height / capsule.getWindowInfo().windowHeight + 8);
    }
    this.stats.place(0, height/2-this.edge-30, widthCard, 60);
    this.progress.place(0, -height/2+65, widthCard, 61);
    this.barWidth = widthCard - 32;
    this.track.clear();
    this.track.fillColor = trackColor;
    this.track.roundRect(-this.barWidth/2, -16, this.barWidth, 5, 2.5);
    this.track.fill();
    this.gauge.clear();
    this.gauge.fillColor = mint;
    this.gauge.roundRect(0, -16, this.barWidth, 5, 2.5);
    this.gauge.fill();
    this.gauge.node.setPosition(-this.barWidth/2, 0, 0);
    this.notice.place(0, -height/2+126, Math.min(292,width-44), 34, ink, 14);
    this.probeBadge.place(-63, -height/2+170, 168, 38, ink, 14);
    this.stressBadge.place(88, -height/2+170, 116, 38, ink, 14);
    this.mapBadge.place(0, -height/2+217, Math.min(widthCard, 276), 44, ink, 15);
    this.shade.place(0, 0, width, height, overlayColor, 0);
    this.dialog.place(0, 0, Math.min(338, widthCard), 267, ink, 24);
    this.probeReport.place(0, 0, Math.min(346, widthCard), 278, ink, 24);
    if (this.choosingMap) this.layoutMapPicker();
    return true;
  }

  render(world: World, best: number, muted: boolean) {
    const relayout = this.layout();
    const widthCard = this.barWidth + 32;
    const seconds = Math.ceil(world.remaining);
    const clock = `${Math.floor(seconds/60)}:${(`0${seconds%60}`).slice(-2)}`;
    this.stats.label('scoreCaption','分数',-widthCard*.33,14,12,dim);
    this.stats.label('score',String(world.score),-widthCard*.33,-8,22,white,true);
    this.stats.label('clock',clock,0,0,25,seconds <= 10 ? amber : mint,true);
    this.stats.label('pause','暂停',widthCard*.35,0,15,white,true);
    const next = world.nextMilestone;
    const limit = next ? next.diameter : MAX_DIAMETER;
    this.progress.label('diameter',`洞口 ${world.diameter.toFixed(1)} m`,-widthCard*.25,12,16,white,true);
    const nextLabel = next ? `下一个 · ${next.label}`
      : world.diameter < MAX_DIAMETER ? `最大 ${MAX_DIAMETER} m` : '已达最大尺寸';
    this.progress.label('next',nextLabel,widthCard*.25,12,13,dim);
    const percent = Math.round(clamp((world.diameter - 1.5)/(limit - 1.5),0,1) * this.barWidth);
    if (relayout || percent !== this.lastPercent) {
      this.lastPercent = percent;
      this.gauge.node.active = percent >= 5;
      if (percent >= 5) this.gauge.node.setScale(percent / this.barWidth, 1, 1);
    }
    const overlay = world.phase === 'paused' || world.phase === 'results';
    const report = this.probeRows.length > 0;
    const picking = this.choosingMap;
    this.shade.node.active = overlay || report || picking;
    this.dialog.node.active = overlay && !report && !picking;
    this.probeReport.node.active = report && !picking;
    this.mapDialog.node.active = picking;
    if (report) {
      this.probeReport.label('title', this.probeTitle, 0, 105, 24, white, true);
      for (let i = 0; i < 6; i++) {
        this.probeReport.label(`row${i}`, this.probeRows[i] ?? '', 0, 62 - i * 25, 14, mint);
      }
      this.probeReport.label('dismiss', '关闭', 0, -110, 17, amber, true);
    }
    this.probeBadge.node.active = !overlay && !report && !picking && (!!this.probeStatus || world.phase === 'ready');
    if (this.probeBadge.node.active) {
      this.probeBadge.label('status', this.probeStatus || '卡顿诊断', 0, 0, 15, amber, true);
    }
    this.stressBadge.node.active = !overlay && !report && !picking && !this.probeStatus && world.phase === 'ready';
    if (this.stressBadge.node.active) this.stressBadge.label('start', '压力测试', 0, 0, 15, amber, true);
    this.mapBadge.node.active = world.phase === 'ready' && !report && !picking && !this.probeStatus;
    if (this.mapBadge.node.active) {
      this.mapBadge.label('map', this.selectedMap.name, -51, 0, 18, white, true);
      this.mapBadge.label('choose', '换地图 ›', 82, 0, 14, mint, true);
    }
    if (!overlay) this.viewState = '';
    const journey = world.journeyNotice;
    const interaction = world.interactionNotice || world.interactionHint;
    this.notice.node.active = !overlay && !picking && (!!interaction || !!journey ||
      world.count === 0 || world.pulse > .39 || world.combo >= 3);
    if (this.notice.node.active) {
      let notice = world.count === 0 ? '按住并朝想去的方向拖动' : `${world.combo} 连吞`;
      if (world.pulse > .39 && world.lastUnlocked) notice = `现在能吞 ${world.lastUnlocked.label}`;
      if (journey) notice = journey;
      if (interaction) notice = interaction;
      this.notice.label('tip',notice,0,0,13,mint,true);
    }
    const phase = world.phase === 'paused' ? 'paused' : 'results';
    if (overlay && (relayout || phase !== this.viewState || phase === 'paused')) {
      this.viewState = phase;
      const paused = phase === 'paused';
      this.dialog.label('title',paused ? '已暂停' : '本局结束',0,91,27,white,true);
      this.dialog.label('detail',paused ? this.selectedMap.name : `得分 ${world.score} · 最高 ${best}`,0,43,18,mint,true);
      this.dialog.label('extra',paused ? '暂停期间倒计时已冻结' : `吞了 ${world.count} 件 · 洞口 ${world.diameter.toFixed(1)} m`,0,10,14,dim);
      this.dialog.label('primary',paused ? '继续游戏' : '再来一局',0,-48,19,amber,true);
      this.dialog.label('secondary',paused ? (muted ? '音效已关' : '音效已开') : '换地图',paused ? -68 : 0,-95,14,dim);
      this.dialog.label('reset',paused ? '重开' : '',68,-95,14,dim);
    }
  }

  // Input events report bottom-left design coordinates.
  actionAt(x: number, y: number, world: World) {
    const cx = x - this.width/2;
    const cy = y - this.height/2;
    if (this.choosingMap) {
      const width = Math.min(370, this.width - 24);
      if (cx > width/2-66 && cx < width/2 && Math.abs(cy - (this.mapDialogHeight/2-31)) < 23) {
        return () => this.closeMapPicker();
      }
      for (const [index, panel] of this.mapCards.entries()) {
        const p = panel.node.position;
        if (Math.abs(cx-p.x) <= this.mapCardWidth/2 && Math.abs(cy-p.y) <= (this.mapCardHeight-7)/2) {
          return () => {
            this.closeMapPicker();
            this.actions.map(MAP_CHOICES[index].id);
          };
        }
      }
      return null;
    }
    if (this.probeRows.length) {
      return Math.abs(cx) < 72 && Math.abs(cy + 110) < 27 ? this.closeProbeReport : null;
    }
    if (world.phase === 'paused' || world.phase === 'results') {
      if (Math.abs(cx) < 60 && Math.abs(cy+48) < 22) {
        return world.phase === 'paused' ? this.actions.resume : this.actions.reset;
      }
      if (world.phase === 'paused' && Math.abs(cy+95) < 22) {
        if (Math.abs(cx+68) < 52) return this.actions.sound;
        if (Math.abs(cx-68) < 52) return this.actions.reset;
      }
      if (world.phase === 'results' && Math.abs(cy+95) < 22 && Math.abs(cx) < 65) return this.openMapPicker;
      return null;
    }
    if (this.mapBadge.node.active && Math.abs(y - 217) < 22 && Math.abs(cx) < Math.min(this.barWidth+32,276)/2) {
      return this.openMapPicker;
    }
    if (world.phase === 'ready' && !this.probeStatus && Math.abs(y - 170) < 19) {
      if (Math.abs(cx + 63) < 84) return this.actions.probe;
      if (Math.abs(cx - 88) < 58) return this.actions.stress;
    }
    const cardWidth = this.barWidth + 32;
    if (y > this.height - this.edge - 60 && Math.abs(cx-cardWidth*.35)<35) return this.actions.pause;
    return null;
  }

  boardAllows(y: number) { return !this.choosingMap && !this.probeRows.length && y > 32 && y < this.height - this.edge - 62; }
  destroy() {
    this.cityCamera.targetTexture = null;
    this.node.destroy();
    this.sceneFrame?.destroy();
    this.sceneTexture?.destroy();
  }
}
