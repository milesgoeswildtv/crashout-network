"""Original facial surfaces, implant cavities, and swept hairstyle for Snake Eyes."""
from math import cos, exp, pi, sin, tau
from random import Random
from mathutils import Euler, Vector

from geometry import boolean, box, grid, oval, swept, tube
from materials import surface

# Height, half-width, front depth, back depth, center offset.
SKULL = (
    (.071,.026,.034,.046,.024), (.095,.105,.104,.111,.012), (.13,.152,.143,.141,.003),
    (.178,.19,.166,.16,.006), (.234,.22,.176,.167,.013), (.298,.23,.181,.183,.017),
    (.364,.224,.183,.189,.021), (.429,.221,.18,.194,.025), (.488,.202,.16,.176,.032),
    (.533,.153,.126,.145,.032), (.562,.076,.081,.097,.035), (.572,.002,.003,.005,.037),
)


def section(z):
    i = next((i for i in range(len(SKULL)-1) if z <= SKULL[i+1][0]), len(SKULL)-2)
    points = [SKULL[max(0,i-1)], SKULL[i], SKULL[i+1], SKULL[min(len(SKULL)-1,i+2)]]
    t = (z-points[1][0]) / (points[2][0]-points[1][0])
    return [b + .5*t*(c-a + t*(2*a-5*b+4*c-d + t*(3*b-3*c+d-a)))
            for a,b,c,d in zip(*(p[1:] for p in points))]


def bump(x,z,cx,cz,sx,sz):
    return exp(-((x-cx)/sx)**2-((z-cz)/sz)**2)


def flesh(x,z):
    # The exposed eye has its own socket, oblique brow compression and tear trough.
    eye = bump(x,z,-.093,.339-.20*(x+.093),.069,.024)
    brow = bump(x,z,-.093,.379-.37*(x+.093),.092,.019)
    nose = bump(x,z,.005,.302,.029,.068) + .6*bump(x,z,-.005,.276,.043,.023)
    d = .035*eye - .027*brow - .044*nose
    d -= .019*bump(x,z,-.125,.274,.075,.043)
    d -= .020*bump(x,z,.078,.205,.066,.060)
    d -= .013*bump(x,z,-.026,.132,.066,.030)
    # Elevated folds are formed from the same skin around both machined recesses.
    for cx,cz,sx,sz in ((.112,.353,.102,.092),(-.147,.231,.058,.052)):
        u,v = (x-cx)/sx,(z-cz)/sz
        radial = (u**4 + v**4)**.25
        d -= .026*exp(-((radial-.92)/.20)**2) * (1+.23*sin(3*u+5*v))
        d += .019*exp(-((radial-.22)/.5)**2)
    return d


def anatomy(m):
    rows = []
    for iy in range(103):
        z = SKULL[0][0] + (SKULL[-1][0]-SKULL[0][0])*iy/102
        width, front, back, offset = section(z)
        row = []
        for j in range(144):
            ang = tau*j/144
            x = width*sin(ang) - .013*bump(0,z,0,.127,1,.057)
            c = cos(ang)
            y = offset - c*(front if c >= 0 else back)
            y += flesh(x,z)*max(0,c)**.72
            row.append((x,y,z))
        rows.append(row)
    face = grid('Continuous asymmetric vinyl sculpt', rows, m, True, True)
    face['bake_transfer'] = True
    # Put the continuous UV seam down the back of the scalp, away from the dice and lips.
    face['preserve_atlas_uv'] = True
    uv = face.data.uv_layers.new(name='UVMap')
    for polygon in face.data.polygons:
        angle_indices = [(face.data.loops[i].vertex_index % 144 + 72) % 144 for i in polygon.loop_indices]
        crossing = max(angle_indices) - min(angle_indices) > 72
        if len(polygon.vertices) == 4:
            for i,j in zip(polygon.loop_indices,angle_indices):
                u = (144 if crossing and j == 0 else j)/144
                v = (face.data.loops[i].vertex_index//144)/102
                uv.data[i].uv = (u,v)
        else:
            for i in polygon.loop_indices:
                j = face.data.loops[i].vertex_index % 144
                # Small endcaps are packed separately from the facial shell.
                bottom = face.data.loops[i].vertex_index < 144
                uv.data[i].uv = (.3+.026*sin(tau*j/144),(-.04 if bottom else 1.04)+.022*cos(tau*j/144))
    return face


def dice(face, dimensions, origin, rotation, pips, paints, number):
    ivory, red, ink = paints
    size = dimensions
    matrix = Euler(rotation).to_matrix()
    front = lambda x, y, z: Vector(origin) + matrix @ Vector((x,y,z))
    cutter = box(f'Implant {number} · seated pocket tool', origin,
                 (size*.986,size*.82,size*.977), None, size*.14, rotation)
    boolean(face,cutter)
    body = box(f'Implant {number} · distressed ivory casting', origin,
               (size,size*.80,size), ivory, size*.12, rotation)
    rim = box(f'Implant {number} · recessed red enamel sidewall', front(0,.022*(size/.17),0),
              (size*1.018,size*.40,size*1.018),red,size*.14,rotation)
    for idx,(u,v) in enumerate(pips):
        rad = size*(.082 if number == 1 else .090)
        obj = oval(f'Implant {number} pip {idx+1} · milling tool',
                   front(u*size,-size*.399,v*size),(rad,rad*.73,rad),None,20,12)
        obj.rotation_euler = rotation
        boolean(body,obj)
        fill = oval(f'Implant {number} pip {idx+1} · black enamel well',
                    front(u*size,-size*.343,v*size),(rad*.86,rad*.37,rad*.86),ink,20,10)
        fill.rotation_euler = rotation
    return body, rim


def hair(mats):
    shave, hair_mat, glint = mats
    # Asymmetric shaved boundary slopes to a close nape. Only the top carries long locks.
    rows = []
    for i in range(25):
        s = i/24
        row = []
        for j in range(88):
            ang = tau*j/88
            edge = .426 + .047*cos(ang) - .033*abs(sin(ang)) + .014*sin(ang)
            z = edge + (.573-edge)*s
            width, front, back, offset = section(min(z,.570))
            c = cos(ang)
            x = (width+.004)*sin(ang)
            y = offset - (front+.005 if c >= 0 else back+.005)*c
            row.append((x,y,z+.002))
        rows.append(row)
    grid('Shaved sides and low nape hairline', rows, shave, True)
    # Left-to-right crown locks, with long leading hooks on the character's right.
    locks = [
        ((-.14,.100,.488),(-.221,.055,.489),(-.223,-.043,.465),(-.250,-.107,.408)),
        ((-.10,.122,.509),(-.210,.021,.540),(-.219,-.096,.502),(-.245,-.161,.453)),
        ((-.06,.095,.550),(-.171,.017,.578),(-.169,-.116,.549),(-.201,-.175,.437)),
        ((-.016,.047,.563),(-.101,-.019,.587),(-.142,-.117,.550),(-.107,-.171,.432)),
        ((.025,.078,.564),(-.026,-.015,.614),(-.085,-.112,.557),(-.043,-.165,.444)),
        ((.077,.091,.552),(.042,-.015,.607),(.013,-.118,.555),(.002,-.166,.468)),
        ((.128,.081,.534),(.098,-.025,.596),(.066,-.124,.552),(.079,-.170,.465)),
        ((.162,.063,.516),(.156,-.024,.568),(.125,-.126,.529),(.134,-.159,.465)),
        ((.176,.090,.497),(.200,.013,.542),(.178,-.088,.513),(.196,-.133,.469)),
        ((.13,.126,.503),(.202,.108,.541),(.225,.064,.509),(.246,.026,.478)),
        ((-.128,.041,.548),(-.094,.142,.566),(-.168,.194,.502),(-.167,.204,.445)),
        ((-.055,.047,.563),(-.060,.154,.576),(-.080,.218,.523),(-.100,.219,.456)),
        ((.001,.063,.569),(.016,.153,.582),(.001,.221,.517),(-.016,.223,.461)),
        ((.071,.049,.555),(.085,.141,.576),(.088,.208,.514),(.068,.220,.462)),
        ((.121,.038,.541),(.144,.116,.561),(.161,.173,.514),(.155,.192,.457)),
        ((-.100,.056,.566),(-.106,.012,.604),(-.153,-.066,.601),(-.197,-.075,.554)),
        ((.006,.050,.585),(.025,.014,.620),(-.027,-.039,.627),(-.069,-.046,.603)),
        ((.074,.065,.569),(.091,.038,.608),(.060,.050,.624),(.038,.091,.618)),
    ]
    rng = Random(1907)
    for idx,path in enumerate(locks):
        w = (.043 if idx < 10 else .037) * rng.uniform(.9,1.15)
        swept(f'Hair lock {idx+1:02}', [(path[0],w*.62,.019),(path[1],w,.022),
               (path[2],w*.57,.014),(path[3],.0007,.001)], hair_mat,
              axis=(0,0,1) if idx < 10 else (0,1,0), subdivision=2)
        if idx in (2,3,4,6,8):
            points = [(x+.004,y-.004,z+(.014 if i==1 else .006 if i==2 else 0),(.04,.63,.48,.01)[i])
                      for i,(x,y,z) in enumerate(path)]
            tube(f'Hair lock {idx+1} sculpt ridge',points,.0012,glint,2)


def build(wrapper):
    import bpy
    before = set(bpy.data.objects)
    skin = surface('cast vinyl','Vinyl · aged warm ochre','b18b70',.67,'dac19d')
    rim = surface('cast vinyl','Vinyl · bruised creases','8f503c',.62,'b87e61')
    shade = surface('cast vinyl','Vinyl · nose and eyelids','b57d58',.62,'d1a078')
    ear_void = surface('cast vinyl','Vinyl · pinna shade','8b5339')
    ivory = surface('porcelain','Dice · distressed ivory','e1c491',.74,'ad7d51')
    red = surface('enamel','Dice · chipped oxblood enamel','783029',.73,'c67254')
    ink = surface('enamel','Pips · dark wells','191215',.32)
    lip = surface('cast vinyl','Lips · burnt sienna','754339',.45,'9c6854')
    mouth = surface('rubber','Mouth · interior','260f14',.28)
    tooth = surface('porcelain','Teeth · ivory resin','ddd1ac',.31)
    globe = surface('porcelain','Sclera · warm ivory','cfaf89',.33)
    iris = surface('enamel','Iris · brown ochre','724729',.57)
    shave = surface('distressed leather','Shaved hair · stubble','30231e',.49,'73503b',grain=780)
    black = surface('satin','Hair · blue black','211b1a',.40,'4b382e')
    gleam = surface('satin','Hair · subtle ridges','372925',.37)
    face = anatomy(skin)
    swept('Neck · canonical rotating plug', [((0,.014,-.049),.059,.064),
          ((0,.014,-.012),.085,.078),((0,.014,.073),.102,.091),
          ((0,.017,.112),.099,.085)], skin, 24)
    # Auricle bowl and folded helix on each side.
    for side in (-1,1):
        x = side*.224
        ear = oval('Ear · outer pinna',(x,-.004,.278),(.062,.042,.087),skin)
        ear.rotation_euler.y = side*.31
        cavity = oval('Ear · concha recess tool',(x+side*.015,-.045,.286),(.034,.023,.049),None)
        boolean(ear,cavity)
        oval('Ear · warm concha floor',(x+side*.013,-.030,.283),(.029,.012,.041),ear_void)
        tube('Ear · antihelix',[(x-side*.012,-.044,.252),(x+side*.006,-.054,.266),
             (x+side*.010,-.055,.291),(x+side*.025,-.042,.308)],.006,skin)
    dice(face,.173,(.117,-.138,.347),(.13,-.40,-.20),
         [(-.25,.25),(.25,.25),(0,0),(-.25,-.25),(.25,-.25)],(ivory,red,ink),1)
    dice(face,.075,(-.147,-.126,.235),(.08,.32,.40),[(-.24,.24),(0,0),(.24,-.24)],(ivory,red,ink),2)
    # The visible eye is seated under a lowered, asymmetric brow.
    eye_center = (-.090,-.161,.335)
    eye = oval('Right eye · recessed sclera',eye_center,(.061,.024,.023),globe)
    eye.rotation_euler.y = -.15
    oval('Right eye · ochre iris',(-.078,-.183,.334),(.018,.0044,.016),iris)
    oval('Right eye · pupil',(-.075,-.187,.333),(.009,.0028,.010),ink)
    tube('Lower eyelid · fleshy rim',[(-.151,-.152,.343,.25),(-.129,-.174,.320,.85),
         (-.094,-.187,.315,1),(-.060,-.176,.319,.85),(-.037,-.154,.332,.25)],.0071,rim)
    tube('Upper eyelid · narrowed edge',[(-.155,-.155,.355,.2),(-.130,-.178,.348,1),
         (-.087,-.189,.342,1.2),(-.054,-.177,.336,.82),(-.038,-.160,.329,.24)],.0085,shade)
    swept('Right brow · angry taper',[((-.175,-.147,.391),.002,.005),
        ((-.128,-.171,.380),.013,.009),((-.072,-.195,.369),.010,.008),
        ((-.043,-.190,.353),.003,.004)],black)
    tube('Left brow fragment',[((.027),-.169,.394),(.043,-.169,.412),(.080,-.164,.435)],.006,black)
    for x in (-.018,.017):
        nostril = oval('Nostril · sculpt pocket tool',(x,-.203,.263),(.012,.011,.006),None)
        boolean(face,nostril)
        oval('Nostril · shadow floor',(x,-.197,.262),(.009,.004,.0045),rim)
    # Actual opening in the facial mesh, with uneven resin teeth behind the lip.
    cavity = oval('Mouth · interior tool',(.013,-.161,.176),(.072,.069,.030),None,48,20)
    cavity.rotation_euler.y = -.24
    boolean(face,cavity)
    inside = oval('Mouth · dark lining',(.013,-.116,.176),(.070,.025,.028),mouth)
    inside.rotation_euler.y = -.24
    tube('Mouth · raised snarling upper lip',[(-.063,-.146,.154,.35),(-.037,-.177,.182,.9),
          (.009,-.187,.202,1),(.039,-.171,.206,1),(.068,-.145,.181,.25)],.009,lip)
    tube('Mouth · compressed lower lip',[(-.063,-.145,.154,.35),(-.026,-.176,.147,.75),
          (.011,-.190,.152,1.05),(.044,-.170,.161,.88),(.068,-.145,.181,.25)],.009,skin)
    for i in range(6):
        x = -.037+i*.017
        z = .169+i*.0035
        box(f'Upper tooth {i+1}',(x,-.165+.0025*abs(i-2),z),(.016,.021,.022+(.008 if i==4 else 0)),
            tooth,.005,(.02,-.11+(i-2)*.055,0))
    for i in range(4):
        x = -.021+i*.017
        box(f'Lower tooth {i+1}',(x,-.150,.148+i*.004),(.015,.017,.011),tooth,.003)
    for path in [
        [(.057,-.150,.470),(.060,-.181,.447),(.069,-.196,.423)],
        [(.198,-.114,.411),(.204,-.118,.387),(.215,-.116,.364)],
        [(.173,-.155,.270),(.162,-.153,.239),(.143,-.145,.224)],
        [(-.189,-.125,.223),(-.180,-.138,.206),(-.162,-.145,.193)],
        [(-.040,-.178,.338),(-.028,-.184,.348),(-.019,-.181,.376)],
        [(-.051,-.163,.315),(-.043,-.163,.301),(-.037,-.177,.293)],
    ]:
        tube('Compression creases around the cast inserts',
             [(*p,(.1,.85,.12)[i]) for i,p in enumerate(path)],.0021,rim)
    hair((shave,black,gleam))
    for obj in set(bpy.data.objects) - before:
        if not obj.parent:
            obj.parent = wrapper
