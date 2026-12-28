import sys
from symphony import *
with TemporaryDirectory() as folder:
    root=Path(folder)
    file=source('Mahler8',root)
    assert file
    for page in map(int,sys.argv[1].split(',')):
        paths=[]
        for size in (1536,2700):
            target=root/str(size)
            subprocess.run(['pdftoppm','-gray','-singlefile','-scale-to',str(size),'-f',str(page),'-l',str(page),file,target],check=True)
            paths.append(target.with_suffix('.pgm'))
        for y in (0,1512):
            target=root/str('crop'+str(y))
            subprocess.run(['pdftoppm','-gray','-singlefile','-scale-to','3600','-y',str(y),'-H','2088','-f',str(page),'-l',str(page),file,target],check=True)
            paths.append(target.with_suffix('.pgm'))
        subprocess.run(['node','profile-mahler.cjs',str(page),*paths],check=True,timeout=110)
