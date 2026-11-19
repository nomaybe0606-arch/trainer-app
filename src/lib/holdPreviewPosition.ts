interface Rect { top:number; bottom:number; left:number; right:number }
/** Bounds are already intersected with safe area, visual viewport and navigation. */
export function holdPreviewPosition(anchor:Rect,bounds:Rect,width:number,height:number) {
  const availableWidth=Math.max(0,bounds.right-bounds.left), availableHeight=Math.max(0,bounds.bottom-bounds.top);
  const w=Math.min(width,availableWidth), h=Math.min(height,availableHeight);
  const below=anchor.bottom+8;
  const top=below+h<=bounds.bottom?below:anchor.top-h-8;
  return {left:Math.max(bounds.left,Math.min((anchor.left+anchor.right-w)/2,bounds.right-w)),
    top:Math.max(bounds.top,Math.min(top,bounds.bottom-h)),width:w,maxHeight:availableHeight};
}
