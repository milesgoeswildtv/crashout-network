"""Zero Hour's chassis is the torso. Every moving assembly hangs from the torso wrapper."""
from math import cos, exp, hypot, pi, sin, tau
from random import Random
import bpy
from mathutils import Vector

from geometry import bevel, boolean, box, grid, group, mod, oval, parent_keep, radial, swept, tube, turned
from materials import surface, weather

CENTER = (0, 0, .297)
POCKETS = 26
BALL = (.228,-.228,0)
BALL_RADIUS = .0118


def rim(name, profile, mat, center=CENTER, **options):
    return radial(name, profile, center, mat, **options)


def ring(name, inner, outer, low, high, mat, center=CENTER, **options):
    edge = min(.005,(outer-inner)*.25,(high-low)*.24)
    return rim(name, [(inner,low+edge),(inner+edge,low),(outer-edge,low),
        (outer,low+edge),(outer,high-edge),(outer-edge,high),(inner+edge,high),
        (inner,high-edge)],mat,center,**options)


def polar(name, radius, angle, depth, dimensions, material, radius_edge=.003, center=CENTER):
    x,y,z = center
    return box(name,(x+radius*sin(angle),y-depth,z+radius*cos(angle)),dimensions,
               material,radius_edge,(0,angle,0))


def cog(name, center, teeth, radius, width, material):
    rows = []
    points = teeth*4
    for layer in range(5):
        row = []
        for i in range(points):
            tip = 1 if i%4 in (1,2) else .86
            rr = radius*(.47 if layer in (0,4) else tip)
            if layer == 2:
                rr *= .98
            a = tau*i/points
            y = (width/2,-width/2,-width*.68,width/2,width/2)[layer]
            row.append((center[0]+rr*sin(a),center[1]+y,center[2]+rr*cos(a)))
        rows.append(row)
    rows.append(rows[0])
    return grid(name,rows,material,True)


def bolt(name, p, mat, radius=.010):
    return turned(name,radius,.010,p,mat,.0012,6)


def slotted_fastener(p, head, recess, size, slant, rear=False):
    direction = -1 if rear else 1
    bolt('Machined hex fastener collar',p,head,size)
    tip=(p[0],p[1]-.0057*direction,p[2])
    plate=turned('Raised shoulder on slotted fastener',size*.77,.004,tip,head,.0011,20)
    driver=box('Slotted driver recess cutter',(tip[0],tip[1]-.002*direction,tip[2]),
               (size*1.22,.004,size*.27),None,.0005,(0,slant,0))
    boolean(plate,driver)
    box('Oxide inside driver slot',(tip[0],tip[1]-.0007*direction,tip[2]),
        (size*1.07,.0008,size*.21),recess,.0003,(0,slant,0))


def fabric_patch(name,rows,outer,lining):
    obj=grid(name,rows,outer)
    obj.data.materials.append(lining)
    mod(obj,'SOLIDIFY','Velvet, backing and rolled ply',thickness=.0075,material_offset=1,material_offset_rim=1)
    mod(obj,'SUBSURF','Bias-cut fabric volume',levels=1,render_levels=1)
    obj['runtime_weight']=1.28
    return obj


def garment(velvet, lining, binding, thread):
    rng=Random(837)
    # Different patterns on both sides leave the observation slots open.
    for side in (-1,1):
        rows=[]
        for i in range(34):
            t=i/33
            row=[]
            for j in range(56):
                u=j/55
                phase=(.55+2.17*t)*side
                rip=(.035+.035*sin(69*u+side)**4+.045*sin(31*u+side)**6)*t**11
                pleat=.021*sin(18*u+6*t)**3+.013*sin(42*u-11*t)*sin(pi*t)
                r=.269+pleat*sin(pi*u)+.024*sin(pi*u)*sin(pi*t)
                front_bound=.012*sin(15*t+side)+.015*sin(36*t)*sin(12*t)
                lift=.063*sin(t*pi)*exp(-((u-.56)/.33)**2)
                x=(r+lift*.6)*sin(phase)
                y=-.122+.326*u+.015*sin(18*u-8*t)+front_bound
                # Pull the front edge back around the side inspection windows.
                y+=.072*sin(pi*t)**4*(1-u)**4
                z=.308+r*cos(phase)+.012*cos(55*u+7*t)*sin(pi*t)-rip
                z=max(z,.002+.008*sin(31*u)**3) if t>.82 else z
                row.append((x,y,z))
            rows.append(row)
        label='Character left' if side>0 else 'Character right'
        fabric_patch(label+' · irregular torn velvet coat panel',rows,velvet,lining)
        inner=[row[3] for row in rows]
        tube(label+' · leather-bound opening',[(x+.002*side,y-.003,z,.66+.31*sin(i*.73)**2)
             for i,(x,y,z) in enumerate(inner)],.0048,binding,2)
        for j in range(1,30):
            p=Vector(rows[j][5]); q=Vector(rows[j+1][5])
            direction=(q-p)
            n=Vector((.002*side,-.003,0))
            tube('Skipped coated thread lock stitch',[p+n,p+n+direction*.47+Vector((.0016*side,0,0))],
                 .00095+(.00032 if j%4 == 0 else 0),thread,1)
        for i in range(41):
            row=rows[-1]
            x,y,z=row[int(i*55/40)]
            tube('Cotton warp pulled through damaged hem',[
                (x,y,z,.70),(x+.003*side,y+.003,z-rng.uniform(.004,.013),1),
                (x+rng.uniform(-.006,.007),y+rng.uniform(-.005,.007),z-rng.uniform(.010,.026),.06)],
                rng.uniform(.00044,.00094),thread if i%7==0 else lining,1)
        flap=[]
        for i in range(14):
            v=i/13
            flap.append([(side*(.174+.075*u+.021*sin(pi*v)),
                          -.142+.044*u+.019*sin(11*u+8*v),
                          .217-.155*v+.037*u-.017*v**14*abs(sin(36*u)))
                         for u in (j/22 for j in range(23))])
        # This-facing wraps the stationary case, leaving the wheel's cylindrical sweep free.
        for i,row in enumerate(flap):
            for j,(x,y,z) in enumerate(row):
                radius=hypot(x,z-CENTER[2])
                if radius < .245:
                    factor=.245/radius
                    flap[i][j]=(x*factor,y,CENTER[2]+(z-CENTER[2])*factor)
        fabric_patch(label+' · pulled inner front facing',flap,velvet,lining)

    hood=[]
    for j in range(26):
        t=j/25
        row=[]
        for i in range(74):
            a=-.53+(pi+1.06)*i/73
            turn=sin(a)
            lobe=.024*sin(5.7*a+1.4*t)**3+.014*sin(9*a+5*t)
            x=(.193+.089*sin(pi*t/1.39)+.014*sin(7*a)+lobe)*cos(a)
            y=.011+(.125+.115*sin(pi*t/1.61))*turn+.017*sin(9*a+7*t)
            z=.492+.084*t+.057*sin(pi*t*.78)*turn+.023*cos(a*5+t*11)
            z-= .017*t**15*abs(sin(33*a))
            z+=.043*sin(pi*t)*max(0,abs(cos(a))-.43)*1.65
            row.append((x,y,z))
        hood.append(row)
    fabric_patch('Double-sided oxblood hood and visible lining',hood,velvet,lining)
    tube('Hood · rolled binding', [(*v,.63+.42*sin(i*pi/73)**2) for i,v in enumerate(hood[-1])],.0067,velvet,2)
    for i in range(2,71,2):
        p=Vector(hood[-3][i]); d=Vector(hood[-3][i+1])-p
        tube('Hood · hidden saddle stitch', [p+Vector((0,0,.002)),p+d*.56+Vector((0,0,.0034))],.0011,thread,1)
    for side in (-1,1):
        tube('Hood · split seam allowance',[(side*.217,.028,.522),(side*.238,.096,.532),
            (side*.207,.159,.553),(side*.085,.203,.580)],.0041,lining,3)


def shoulder_socket(side, steel, bronze, brass):
    # Hardpoint is model-space trim around the existing compact arm anchors.
    for name,section,mat in [
        ('Forged hollow shoulder saddle',[(.049,-.046),(.073,-.048),(.086,-.027),(.086,-.008),
            (.077,.011),(.065,.015),(.051,.014)],steel),
        ('Brass shoulder mouth · worn face',[(.049,.008),(.056,.006),(.075,.008),
            (.078,.017),(.071,.022),(.050,.021)],brass),
        ('Hardpoint internal thrust bushing',[(.038,-.034),(.052,-.034),(.052,.016),(.041,.019)],bronze),
    ]:
        piece=rim(name,section,mat,(0,0,0),count=82)
        piece.rotation_euler.z=side*pi/2
        piece.location=(side*.324,.008,.468)
    swept('Shoulder · forged tang to chassis',[((side*.209,.014,.451),.058,.059),
          ((side*.265,.015,.463),.063,.073),((side*.296,.014,.469),.051,.065)],
          steel,18,axis=(0,0,1),subdivision=2)


def build(wrapper):
    before = set(bpy.data.objects)
    steel = surface('blackened steel','Chassis · blackened steel','4b4140',.78,'8a7560')
    brass = surface('antique brass','Turned brass · aged amber','956839',.83,'c8a277')
    black_brass = surface('antique brass','Dark bronze · tarnished','61432d',.81,'b98350')
    polished = surface('antique brass','Contact edges · polished brass','cf9a58',.40)
    enamel_black = surface('enamel','Pockets · black lacquer','18141b',.5,'51413b')
    enamel_red = surface('enamel','Pockets · oxblood lacquer','7d172a',.62,'b24945')
    emerald = surface('enamel','Zero · deep emerald glaze','0b744e',.52,'35a67b')
    ivory = surface('porcelain','Ball · aged ivory','e2c391',.57,'f1e0bc')
    velvet = surface('velvet','Garment · distressed oxblood velvet','511121',.73,'8d2942')
    lining = surface('wool','Garment · open-weave underlining','352024',.67,'73424a')
    leather = surface('distressed leather','Bindings · burnt leather','2f2225',.62,'67404a')
    thread = surface('satin','Ochre garment thread','957251',.48)
    for material,stain,scale,strength in [
        (steel,'151518',122,.79),(brass,'322922',162,.62),
        (black_brass,'252230',135,.77),(polished,'68533d',202,.67),
    ]:
        weather(material,'machined',stain,scale,strength)
    weather(velvet,'pile','2b0813',266,.69)
    weather(lining,'pile','86606a',191,.76)
    wrapper['cosmeticMotion']='zero-hour-roulette'
    rotor = group('zero_hour_rotor',wrapper,CENTER)
    race = group('zero_hour_ball_race',wrapper,CENTER)
    ball = group('zero_hour_ball',race,(0,0,0))
    ball.location = BALL
    race.rotation_euler.y = .74

    housing = rim('Main casting · thick open-centre mechanical chassis',
        [(.228,-.188),(.259,-.203),(.278,-.169),(.279,-.118),(.278,-.082),
         (.284,.119),(.275,.172),(.260,.206),(.238,.208),(.228,.191),
         (.234,.153),(.245,.124),(.234,-.112)],steel, count=112)
    housing['bake_transfer'] = True
    housing['runtime_weight'] = 1.24
    for sign in (-1,1):
        arch = rim('Side observation opening · scalloped rib',[(.265,.072),(.278,.059),(.291,.105),(.281,.151),(.267,.144)],
                   black_brass,span=((pi*.24 if sign>0 else pi*1.25),(pi*.77 if sign>0 else pi*1.76)),count=55)
        arch['runtime_weight'] = 1.15
    for side in (-1,1):
        tool = box('Side cast inspection window cutter',(side*.263,-.005,.280),
                   (.125,.233,.151),None,.028,(0,side*.16,0))
        boolean(housing,tool)
    ring('Front clamping ring',.249,.277,.162,.207,black_brass)
    ring('Front face plate · dark bronze',.246,.277,.204,.219,black_brass)
    ring('Fine machined trim inside face plate',.243,.250,.213,.225,polished)
    ring('Fine machined trim outside face plate',.272,.277,.209,.223,brass)
    ring('Fixed ball race · outer lip',.246,.252,.202,.227,polished)
    ring('Ball race · deep blackened trough',.229,.246,.178,.198,steel)
    ring('Front retaining rail for captive ball',.246,.251,.221,.237,polished)
    ring('Outer perimeter · blackened gasket',.270,.280,.139,.152,steel)
    ring('Housing wall · rear support band',.248,.276,-.192,-.165,black_brass)
    ring('Machined brass side rail',.268,.283,-.113,-.089,brass)
    ring('Machined brass front rail',.268,.284,.087,.107,brass)
    ring('Counter-bore and rear seat',.183,.246,-.204,-.178,steel)
    # Hinged clamps cross the seat at cardinal positions. The face remains recessed between them.
    for i in range(8):
        a = tau*i/8
        polar('Front band · dovetail keeper',.266,a,.221,(.035,.016,.044),black_brass,.005)
        polar('Front band · clamp crest',.268,a,.232,(.023,.008,.038),brass,.004)
        for radius in (.257,.280):
            slotted_fastener((radius*sin(a),-.240,.297+radius*cos(a)),polished,steel,.0058,a+.24)
        polar('Rear chassis · band tie',.244,a,-.197,(.047,.047,.065),brass,.004)
    # A separated rotor contains the sloped pocket floors, standing divides and spindle.
    old = set(bpy.data.objects)
    ring('Wheel · outer rail around pockets',.206,.221,.180,.212,brass)
    ring('Wheel · inner band around pockets',.133,.145,.155,.188,polished)
    rim('Wheel · blackened structural disc',[(.006,.090),(.211,.090),(.219,.145),(.197,.166),
        (.151,.162),(.132,.139),(.006,.136)],steel)
    divisions = POCKETS
    for index in range(divisions):
        a = index*tau/divisions
        material = emerald if index == 0 else enamel_red if index%2 else enamel_black
        pocket = rim('Single emerald zero pocket' if index == 0 else f'Recessed pocket {index:02}',
            [(.142,.142),(.213,.164),(.210,.176),(.143,.155)],material,span=(a+.012,a+tau/divisions-.012),count=7)
        if index == 0:
            pocket['runtime_accent'] = 'emerald'
        divider = polar('Raised brass pocket divider',.175,a,.177,(.0075,.015,.071),polished,.0017)
        divider.rotation_euler.x = -.23*cos(a)
        divider.rotation_euler.z = .23*sin(a)
    ring('Dark stepped croupier bowl',.031,.137,.134,.153,enamel_black)
    ring('Spindle seat · rolled brass lip',.026,.077,.141,.182,brass)
    turned('Central spindle barrel',.035,.072,(0,-.181,.297),black_brass)
    turned('Central spindle · polished hub',.032,.048,(0,-.233,.297),brass)
    turned('Central spindle · etched crown',.018,.019,(0,-.259,.297),polished)
    for i in range(4):
        a = tau*i/4+pi/4
        swung = [(r*sin(a),y,.297+r*cos(a),thickness)
                 for r,y,thickness in [(.018,-.221,1.2),(.044,-.219,1),(.081,-.229,.78),(.098,-.234,.88)]]
        tube('Central spindle · turned radial lever',swung,.008,brass)
        oval('Central spindle · lever handle',swung[-1][:3],(.013,.012,.013),polished,20,10)
    for obj in set(bpy.data.objects)-old:
        parent_keep(obj,rotor)
    obj = oval('Captive roulette ball',(BALL[0],BALL[1],CENTER[2]),(BALL_RADIUS,)*3,ivory,48,24)
    obj['runtime_accent'] = 'ivory'
    parent_keep(obj,ball)

    # Rear cover is open-spoked so the gears and real depth read at an angle.
    ring('Rear · forged perimeter',.173,.218,-.218,-.190,brass)
    ring('Rear · narrow turned witness line',.190,.195,-.225,-.213,polished)
    ring('Rear · axle shoulder',.044,.100,-.238,-.153,black_brass)
    turned('Rear shaft · axle cartridge',.048,.093,(0,.205,.297),brass)
    turned('Rear shaft · bearing cap',.026,.025,(0,.262,.297),polished)
    for i in range(8):
        a = i*tau/8 + pi/8
        polar('Rear reinforcement · cast radial spoke',.129,a,-.199,(.025,.039,.164),black_brass,.006)
        polar('Rear reinforcement · brass stiffener',.137,a,-.225,(.012,.012,.118),brass,.003)
        slotted_fastener((.201*sin(a),.223,.297+.201*cos(a)),brass,steel,.0085,a+.21,rear=True)
    for x,y,z,r,teeth in [(.004,.158,.298,.148,30),(-.130,.172,.394,.058,14),
                          (.131,.168,.188,.065,16),(-.132,.172,.182,.056,14),
                          (.131,.163,.401,.060,16)]:
        cog('Rear transmission · exposed involute-style gear',(x,y,z),teeth,r,.025,brass)
        turned('Rear transmission · gear pin',r*.25,.052,(x,y+.011,z),steel)
    for side in (-1,1):
        for index,(x,y,z,r) in enumerate([(side*.270,-.078,.271,.062),(side*.271,-.059,.358,.040),
                                           (side*.266,.033,.230,.041)]):
            gear=cog('Exposed side train · separate gear',(0,0,0),16-index*2,r,.018,
                     brass if index!=1 else black_brass)
            gear.location=(x,y,z)
            gear.rotation_euler.z=side*1.04
        swept('Chassis · flanged side case', [((side*.274,.078,.166),.014,.014),
            ((side*.293,.067,.254),.020,.017),((side*.302,.053,.335),.016,.016),
            ((side*.272,.046,.418),.018,.018)],black_brass,14,axis=(1,0,0),subdivision=2)
        tube('Machined side case witness line',[(side*.288,.066,.170),(side*.306,.056,.252),
             (side*.314,.044,.331),(side*.289,.034,.423)],.0048,brass,3)
        shoulder_socket(side,steel,black_brass,brass)
    # End fittings are authored as overlapping closures, leaving the shared joint positions intact.
    for label,r,z,h in [('Neck',.080,.566,.057),('Waist',.111,.030,.062)]:
        rows = [[(r*cos(i*tau/64),r*.81*sin(i*tau/64),zz) for i in range(64)] for zz in (z-h/2,z+h/2)]
        bevel(grid(label+' · blackened hardpoint',rows,steel,True,True),.008)
        for zz in (z-h*.32,z+h*.33):
            rows = [[((r+.003)*cos(i*tau/64),(r+.003)*.81*sin(i*tau/64),v)
                     for i in range(64)] for v in (zz-.004,zz+.004)]
            bevel(grid(label+' · antique brass facing',rows,brass,True,True),.002)
    for j in range(10):
        a=tau*j/10
        x,z=.079*cos(a),.572+.003*sin(3*a)
        block=box('Neck collar machined castellations',(x,.065*sin(a),z),(.023,.019,.025),
                  black_brass,.002,(0,0,a))
    garment(velvet,lining,leather,thread)
    for obj in set(bpy.data.objects)-before:
        if not obj.parent:
            obj.parent = wrapper
