"""Bake the floating airstrip and release smoke using Pillow. Run from any directory."""
from pathlib import Path
from math import cos, sin, pi
import random
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / "assets" / "aircraft"
SIZE = (320, 192)
S = 2


def airfield(state, frame):
    w, h = SIZE
    im = Image.new("RGBA", (w*S, h*S))
    d = ImageDraw.Draw(im)
    rng = random.Random(915)
    phase = frame * pi / 2

    def project(x, y, z=0):
        return (round(S*(160+.98*x+.49*y)), round(S*(105-.205*x+.53*y-z)))

    def poly(points, color):
        d.polygon([project(*p) for p in points], fill=color)

    def line(points, color, width=1):
        d.line([project(*p) for p in points], fill=color, width=max(1,round(width*S)))

    def spot(x,y,z,r,color):
        px,py=project(x,y,z)
        d.ellipse((px-r*S,py-r*S,px+r*S,py+r*S), fill=color)

    def plate(x0,y0,x1,y1,z,color):
        poly([(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)],color)

    def slab(shape, bottom, top, colors):
        # Only the two faces oriented towards the camera are visible.
        for a,b in zip(shape,shape[1:]+shape[:1]):
            dx,dy=b[0]-a[0],b[1]-a[1]
            if -.205*dy-.53*dx <= 0:
                continue
            poly([(*a,bottom),(*b,bottom),(*b,top),(*a,top)],colors[1 if abs(dx)>abs(dy) else 2])
        poly([(*p,top) for p in shape],colors[0])

    def box(x0,y0,x1,y1,bottom,top,colors):
        slab([(x0,y0),(x1,y0),(x1,y1),(x0,y1)],bottom,top,colors)

    def chamfer(x0,y0,x1,y1,c):
        return [(x0+c,y0),(x1-c,y0),(x1,y0+c),(x1,y1-c),(x1-c,y1),(x0+c,y1),(x0,y1-c),(x0,y0+c)]

    def hangar(cx, cy, length, width, broken=False):
        x0,x1=cx-length/2,cx+length/2
        # Open doors face the apron. Roof seams follow each facet of the barrel vault.
        section=[(-.5,4),(-.5,11),(-.40,17),(-.21,21),(0,22),(.21,21),(.40,17),(.5,11),(.5,4)]
        roof=['#65747b','#b2c3bd','#d9d8c2','#bfc6b8','#a5b4ad','#879998','#687e81','#526972']
        for j,((a,za),(b,zb)) in enumerate(zip(section,section[1:])):
            end=x1-(7+j%3) if broken and j in (3,4,5) else x1
            poly([(x0,cy+a*width,za),(end,cy+a*width,za),(end,cy+b*width,zb),(x0,cy+b*width,zb)], roof[j])
            for x in range(round(x0+4),round(end),6):
                line([(x,cy+a*width,za+.2),(x,cy+b*width,zb+.2)],'#82918e',.6)
        poly([(x0,cy+a*width,z) for a,z in section], '#91a09a')
        poly([(x0,cy-width*.35,4),(x0,cy-width*.35,13),(x0,cy+width*.35,13),(x0,cy+width*.35,4)],'#263c45')
        for p in [-.32,-.18,.18,.32]:
            line([(x0,cy+p*width,5),(x0,cy+p*width,12)],'#50626a',.9)
        line([(x0,cy-width*.37,14),(x0,cy+width*.37,14)],'#d69a58',1.7)

    def scorch(x,y,r):
        edges=[1+rng.random()*.46 for _ in range(14)]
        for size,col in [(1,'#61574d'),(.76,'#423e3a'),(.47,'#303439')]:
            poly([(x+cos(i*pi/7)*r*m*size,y+sin(i*pi/7)*r*.68*m*size,4.3) for i,m in enumerate(edges)],col)

    # A shallow shadow separates the hull from the water and holds a steady visual anchor.
    poly([(*p,-24) for p in chamfer(-118,-38,126,54,16)],(18,49,65,53))
    for rail in [-29,27]:
        shape=chamfer(-118,rail-9,118,rail+9,9)
        slab(shape,-20,-7,('#526e72','#944f42','#5a4240'))
        slab(shape,-11,-7,('#667d78','#be7453','#a86548'))
    deck=chamfer(-124,-47,124,47,9)
    slab(deck,-10,0,('#6e7872','#425c61','#384950'))
    for x in range(-106,117,15):
        line([(x,46,-9),(x+10,46,-1)],'#7b8b87',1.5)
        line([(x+10,46,-9),(x,46,-1)],'#536b6b',1)
    slab(deck,.1,3,('#9a9f8d','#c4b9a0','#8e8f82'))
    for x in range(-111,120,14):
        line([(x,-43,3.1),(x,42,3.1)],'#838c81',.7)
    # Concrete apron, dark runway, threshold piano keys, dashed center and taxiway turnoffs.
    plate(-115,-1,115,37,3.2,'#39494e')
    for x in range(-110,114,12):
        shade=rng.choice(['#3e4d51','#3b4a4d','#415052'])
        plate(x,1,x+5,35,3.23,shade)
    for y in [1,35]:
        line([(-113,y,3.3),(113,y,3.3)],'#d8d6b9',1.4)
    for x in range(-72,77,18):
        plate(x,17,x+9,19,3.4,'#ece4c7')
    for x in [-109,99]:
        for y in range(5,33,5):
            plate(x,y,x+10,y+2.1,3.4,'#e2dec5')
    for x in [-80,73]:
        plate(x,6,x+7,9,3.4,'#d2cdb2')
        plate(x,27,x+7,30,3.4,'#d2cdb2')
    for x in [-56,52]:
        line([(x-8,-26,3.4),(x-8,-8,3.4),(x,-1,3.4),(x+6,2,3.4)],'#deaa51',1.8)
    for _ in range(96):
        x,y=rng.uniform(-112,110),rng.uniform(-43,42)
        if 2<y<34:
            line([(x,y,3.5),(x+rng.uniform(.5,4),y,3.5)],'#485452',.48)
    for x in range(-111,113,10):
        plate(x,42,x+5,45,3.5,'#d7a358' if (x//10)%3==0 else '#636f65')
    if state:
        scorch(24,15,14 if state==1 else 22)
        scorch(-52,28,8 if state==1 else 16)
        line([(-64,35,3.7),(-51,25,3.7),(-48,26,3.7),(-37,17,3.7),(-29,16,3.7)],'#242f32',2)
    # The control cab, roof overhang and four-pane glazing read at game scale.
    tx,ty=74,-27
    if state<2:
        box(tx-11,ty-11,tx+11,ty+11,3,9,('#adae9a','#717f7c','#5f6f70'))
        box(tx-6,ty-6,tx+6,ty+6,9,31,('#abb3a9','#c3c0aa','#878f84'))
        box(tx-6,ty-6,tx+6,ty+6,19,22,('#a65d48','#ab634c','#864d40'))
        box(tx-10,ty-9,tx+10,ty+9,30,33,('#d0c3a8','#5c7479','#374e59'))
        box(tx-9,ty-8,tx+9,ty+8,33,41,('#c8dad3','#64959d','#365967'))
        for x in [tx-4,tx+3]:
            line([(x,ty+8,33),(x,ty+8,41)],'#334e57',1.5)
        box(tx-11,ty-10,tx+11,ty+10,41,43,('#cfcab5','#9a9e91','#6c7978'))
        line([(tx,ty,43),(tx,ty,52)],'#485e63',1.4)
        spot(tx,ty,52,1.6,'#ffcd78' if frame==0 else '#b7694c')
    else:
        scorch(tx,ty,18)
        box(tx-9,ty-8,tx+9,ty+8,3,9,('#77786b','#585d57','#465654'))
        line([(tx,ty,8),(tx+10,ty,22)],'#424e50',2)
    if state<2:
        hangar(-56,-28,44,26,state==1)
        hangar(6,-30,32,22)
        for x in [-94,-86]:
            box(x,-34,x+6,-27,3,7,('#beae82','#8d8567','#756854'))
    else:
        # Part of the near lip has fallen in; the lower girders show through the break.
        poly([(-34,47,3.8),(-29,29,3.8),(-20,30,3.8),(-14,18,3.8),(-8,27,3.8),
              (1,24,3.8),(-1,37,3.8),(8,47,3.8)],'#343b3d')
        for x in [-30,-19,-8]:
            line([(x,44,3.9),(x+9,32,3.9)],'#805f50',2)
        poly([(-33,44,4),(-28,32,4),(-19,34,5),(-22,45,6)],'#797969')
        line([(-33,45,4),(-23,45,6)],'#c4b395',1.7)
        for x,y,l in [(-66,-29,20),(-38,-24,12),(2,-31,15)]:
            scorch(x,y,l)
            poly([(x-l,y-8,4),(x-6,y-12,11),(x+l,y,7),(x+l-5,y+8,4)],'#707c78')
            for k in [-8,1,8]:
                line([(x+k,y-8,6),(x+k+4,y+6,4)],'#92978a',1.2)
        for x in [-53,13,36,65]:
            line([(x,-25,4),(x+5,-25,14),(x+10,-20,9)],'#4b4d45',1.8)
    if state<2:
        line([(-99,-19,3),(-99,-19,20)],'#596d6e',1.5)
        for n in range(3):
            a=-99-n*4; z=20-n*.9
            poly([(a,-19,z+1.8),(a-4,-19,z+.7+sin(phase)*n*.5),(a-4,-19,z-1.5+sin(phase)*n*.5),(a,-19,z-2)],
                 '#c16e4f' if n%2==0 else '#e8dfc3')
        for i,x in enumerate(range(-108,112,22)):
            for y in [-2.3,38.5]:
                spot(x,y,4.3,1.5,'#ffe7a2' if (i-frame)%4==0 else '#9dbfbd')
    if state:
        vapour=Image.new("RGBA",im.size)
        cloud=ImageDraw.Draw(vapour)
        for x,y in ([(23,16)] if state==1 else [(-52,-24),(24,14),(75,-28)]):
            for j in range(5):
                f=(j+frame/4)%5
                px,py=project(x-f*2.15+sin(f*2)*1.6,y,6+f*4.6)
                r=(2.1+f*1.12)*S
                alpha=round(210*(1-f/5))
                cloud.ellipse((px-r,py-r,px+r,py+r),fill=(84,87,80,alpha))
                cloud.ellipse((px-r*1.05,py-r*1.13,px+r*.40,py+r*.35),fill=(146,147,133,alpha))
            spot(x,y,5,1.4,'#efa45d')
        im=Image.alpha_composite(im,vapour)
    return im.resize(SIZE,Image.Resampling.LANCZOS)


def launch_smoke(step):
    # The flash contracts while a cluster of illuminated vapour lobes rolls backwards.
    im=Image.new("RGBA",(112*S,56*S))
    layer=ImageDraw.Draw(im)
    t=step/7
    rng=random.Random(61)
    for i in range(14):
        u=i/13
        x=79-(9+46*t)*u+rng.uniform(-1.6,1.6)
        y=28+sin(u*9)*3*t+rng.uniform(-5,5)*(.4+t)
        r=(2.3+3.1*u+5*t)*(1-.22*abs(sin(i)))
        alpha=int(185*(1-.78*t)*(1-.35*u))
        for ox,oy,rr,col in [(0,1,r,(92,110,115,alpha)),(0,-.3,r*.87,(171,184,179,alpha)),(-.6,-1.6,r*.65,(220,221,202,alpha))]:
            layer.ellipse(tuple(round(v*S) for v in (x+ox-rr,y+oy-rr,x+ox+rr,y+oy+rr)),fill=col)
    if step<4:
        length=[12,22,15,7][step]
        for mult,half,col in [(1,4,'#ff9d49'),(.67,2,'#ffec9d')]:
            layer.polygon([(80*S,(28-half)*S),((80-length*mult)*S,28*S),(80*S,(28+half)*S)],fill=col)
    return im.resize((112,56),Image.Resampling.LANCZOS)


if __name__=="__main__":
    OUT.mkdir(parents=True,exist_ok=True)
    field=Image.new("RGBA",(SIZE[0]*4,SIZE[1]*3))
    for state in range(3):
        for frame in range(4):
            field.paste(airfield(state,frame),(frame*SIZE[0],state*SIZE[1]))
    field.save(OUT/"floating-airfield.png",optimize=True)
    smoke=Image.new("RGBA",(112*8,56))
    for i in range(8):
        smoke.paste(launch_smoke(i),(112*i,0))
    smoke.save(OUT/"launch-smoke.png",optimize=True)
