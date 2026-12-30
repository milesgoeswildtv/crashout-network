"""Zero Hour's chassis is the torso. Every moving assembly hangs from the torso wrapper."""
from math import cos, pi, sin, tau
from random import Random
import bpy

from geometry import bevel, boolean, box, grid, group, mod, oval, parent_keep, radial, swept, tube, turned
from materials import surface

CENTER = (0, 0, .289)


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


def garment(velvet, edge, thread):
    rng = Random(72)
    # Cut panels drape behind the mechanical body, leaving the entire front annulus exposed.
    for side in (-1,1):
        rows = []
        for r in range(19):
            t = r/18
            row = []
            for k in range(31):
                u = k/30
                a = (.60 + 2.17*t) * side
                radial_offset = .030*sin(pi*u)*sin(pi*t) + .010*sin(19*u+12*t)
                radius = .269 + radial_offset + (.068 if k > 17 else .035)*sin(pi*u)
                x = radius*sin(a)
                y = -.074 + .275*u + .024*sin(16*u-5*t) + .023*cos(6*t)
                z = .303 + radius*cos(a) + .014*sin(17*t+11*u)
                z -= (t**17)*(.013+.058*(.5+.5*sin(51*u))**3)
                row.append((x,y,z))
            rows.append(row)
        panel_name = 'Left' if side>0 else 'Right'
        obj = grid(panel_name+' · folded velvet jacket fragment',rows,velvet)
        mod(obj,'SOLIDIFY','Layered garment thickness',thickness=.009)
        mod(obj,'SUBSURF','Tailored drape surface',levels=1,render_levels=1)
        tube(panel_name+' · peeled leather seam',[(x+side*.004,y-.004,z) for x,y,z in [row[2] for row in rows]],
             .0054,edge,2)
        for i in range(1,18,2):
            p,q = rows[i][2],rows[i+1][2]
            tube('Torn jacket · saddle stitch',[((p[0]*.8+q[0]*.2)+side*.008,p[1],p[2]),
                 ((p[0]*.5+q[0]*.5)+side*.008,(p[1]+q[1])*.5,(p[2]+q[2])*.5)],.0016,thread,1)
        for i in range(15):
            x,y,z = rows[-1][i*2]
            tube('Hem · frayed thread',[(x,y,z),(x+side*.004,y+.003,z-rng.uniform(.006,.025),.04)],
                 rng.uniform(.0007,.0013),edge,1)

    hood = []
    for r in range(15):
        h = r/14
        row = []
        for i in range(52):
            a = -.46 + (pi+.92)*i/51
            x = (.21+.074*sin(pi*h/1.28)+.011*sin(6*a))*cos(a)
            y = .030 + (.132+.095*sin(pi*h/1.44))*sin(a) + .012*sin(9*a+7*h)
            z = .484+.084*h+.047*sin(pi*h*.8)*sin(a) + .018*cos(a*5+h*10)
            row.append((x,y,z))
        hood.append(row)
    obj = grid('Collapsed torn velvet hood',hood,velvet)
    mod(obj,'SOLIDIFY','Velvet and lining',thickness=.012)
    mod(obj,'SUBSURF','Hood folds',levels=1,render_levels=1)
    tube('Hood · turned lip', [(*v,.65+.37*sin(i*pi/51)) for i,v in enumerate(hood[-1])],
         .0082,velvet,2)
    tube('Hood · inset seam',[tuple(v) for v in hood[-3][::2]],.0028,thread,2)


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
    velvet = surface('velvet','Garment · distressed oxblood velvet','621728',.77,'a74446')
    leather = surface('distressed leather','Bindings · burnt leather','2f2225',.62,'67404a')
    thread = surface('satin','Ochre garment thread','957251',.48)
    rotor = group('zero_hour_rotor',wrapper,CENTER)
    race = group('zero_hour_ball_race',wrapper,CENTER)
    ball = group('zero_hour_ball',race,(0,0,0))
    ball.location = (.169,-.218,-.164)

    housing = rim('Main casting · thick open-centre mechanical chassis',
        [(.228,-.188),(.259,-.203),(.278,-.169),(.279,-.118),(.278,-.082),
         (.284,.119),(.275,.172),(.260,.206),(.238,.208),(.228,.191),
         (.234,.153),(.245,.124),(.234,-.112)],steel, count=112)
    housing['bake_transfer'] = True
    for side in (-1,1):
        tool = box('Side cast inspection window cutter',(side*.263,-.005,.280),
                   (.125,.233,.151),None,.028,(0,side*.16,0))
        boolean(housing,tool)
    ring('Front clamping ring',.249,.277,.162,.207,black_brass)
    ring('Front lip · polished chamfer',.247,.277,.208,.223,brass)
    ring('Fixed ball race · outer lip',.232,.251,.204,.228,polished)
    ring('Ball race · deep blackened trough',.213,.246,.180,.196,steel)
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
            bolt('Front clamp · recessed hex bolt',(radius*sin(a),-.240,.289+radius*cos(a)),polished,.0055)
        polar('Rear chassis · band tie',.244,a,-.197,(.047,.047,.065),brass,.004)
    # A separated rotor contains the sloped pocket floors, standing divides and spindle.
    old = set(bpy.data.objects)
    ring('Wheel · outer rail around pockets',.206,.221,.180,.212,brass)
    ring('Wheel · inner band around pockets',.133,.145,.155,.188,polished)
    rim('Wheel · blackened structural disc',[(.006,.090),(.211,.090),(.219,.145),(.197,.166),
        (.151,.162),(.132,.139),(.006,.136)],steel)
    divisions = 26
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
    turned('Central spindle barrel',.035,.072,(0,-.181,.289),black_brass)
    turned('Central spindle · polished hub',.032,.048,(0,-.233,.289),brass)
    turned('Central spindle · etched crown',.018,.019,(0,-.259,.289),polished)
    for i in range(4):
        a = tau*i/4+pi/4
        swung = [(r*sin(a),y,.289+r*cos(a),thickness)
                 for r,y,thickness in [(.018,-.221,1.2),(.044,-.219,1),(.081,-.229,.78),(.098,-.234,.88)]]
        tube('Central spindle · turned radial lever',swung,.008,brass)
        oval('Central spindle · lever handle',swung[-1][:3],(.013,.012,.013),polished,20,10)
    for obj in set(bpy.data.objects)-old:
        parent_keep(obj,rotor)
    obj = oval('Captive roulette ball',(.169,-.218,.125),(.0187,.0187,.0187),ivory)
    obj['runtime_accent'] = 'ivory'
    parent_keep(obj,ball)

    # Rear cover is open-spoked so the gears and real depth read at an angle.
    ring('Rear · forged perimeter',.173,.218,-.218,-.190,brass)
    ring('Rear · narrow turned witness line',.190,.195,-.225,-.213,polished)
    ring('Rear · axle shoulder',.044,.100,-.238,-.153,black_brass)
    turned('Rear shaft · axle cartridge',.048,.093,(0,.205,.289),brass)
    turned('Rear shaft · bearing cap',.026,.025,(0,.262,.289),polished)
    for i in range(8):
        a = i*tau/8 + pi/8
        polar('Rear reinforcement · cast radial spoke',.129,a,-.199,(.025,.039,.164),black_brass,.006)
        polar('Rear reinforcement · brass stiffener',.137,a,-.225,(.012,.012,.118),brass,.003)
        bolt('Rear cover · structural hex bolt',(.199*sin(a),.231,.289+.199*cos(a)),polished,.008)
    for x,y,z,r,teeth in [(.004,.158,.298,.148,30),(-.130,.172,.394,.058,14),
                          (.131,.168,.188,.065,16),(-.132,.172,.182,.056,14),
                          (.131,.163,.401,.060,16)]:
        cog('Rear transmission · exposed involute-style gear',(x,y,z),teeth,r,.025,brass)
        turned('Rear transmission · gear pin',r*.25,.052,(x,y+.011,z),steel)
    for side in (-1,1):
        x = side*.274
        gear = cog('Side sight window · gear train',(0,0,0),14,.064,.025,black_brass)
        gear.location = (x,.001,.268)
        gear.rotation_euler.z = pi/2
        pinion = cog('Side sight window · pinion',(0,0,0),11,.042,.021,brass)
        pinion.location = (side*.283,-.047,.344)
        pinion.rotation_euler.z = pi/2
        tube('Side chassis · load brace',[(side*.283,.048,.179),(side*.294,.071,.305),
             (side*.282,.068,.411)],.016,brass,2)
        # Shoulder mount flank supports end inside the arms' neutral overlap zone.
        swept('Forged shoulder mounting lug', [((side*.215,.012,.443),.069,.073),
              ((side*.300,.015,.469),.071,.084),((side*.344,.023,.468),.055,.067)],
              steel,16,axis=(0,0,1))
        tube('Shoulder yoke · rolled edge',[(side*.221,-.060,.400),(side*.283,-.068,.437),
             (side*.321,-.049,.480),(side*.292,.019,.524)],.008,brass,2)
    # End fittings are authored as overlapping closures, leaving the shared joint positions intact.
    for label,r,z,h in [('Neck',.082,.569,.055),('Waist',.127,.023,.071)]:
        rows = [[(r*cos(i*tau/64),r*.81*sin(i*tau/64),zz) for i in range(64)] for zz in (z-h/2,z+h/2)]
        bevel(grid(label+' · blackened hardpoint',rows,steel,True,True),.008)
        for zz in (z-h*.32,z+h*.33):
            rows = [[((r+.003)*cos(i*tau/64),(r+.003)*.81*sin(i*tau/64),v)
                     for i in range(64)] for v in (zz-.004,zz+.004)]
            bevel(grid(label+' · antique brass facing',rows,brass,True,True),.002)
    garment(velvet,leather,thread)
    for obj in set(bpy.data.objects)-before:
        if not obj.parent:
            obj.parent = wrapper
