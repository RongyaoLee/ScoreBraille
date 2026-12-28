from symphony import HERE, SCORES, source, TemporaryDirectory, ThreadPoolExecutor, Path, os, subprocess, json

def audit(task):
    name, path, number = task
    with TemporaryDirectory() as folder:
        files = []
        for size, y in [(2700, None), (1536, None), (3600, 0), (3600, 1512)]:
            base = Path(folder) / f"{size}-{y}"
            flags = [] if y is None else ["-y",str(y),"-H","2088"]
            subprocess.run(["pdftoppm","-gray","-singlefile","-scale-to",str(size),*flags,
                            "-f",str(number),"-l",str(number),path,base],check=True,timeout=50)
            files.append(base.with_suffix(".pgm"))
        result = subprocess.check_output(["node", HERE/"empty-audit.cjs",*files], timeout=200)
        return {"name":name,"page":number,**json.loads(result)}

name=os.environ["SCOREBRAILLE_GROUP"]
with TemporaryDirectory() as folder, ThreadPoolExecutor(max_workers=2) as pool:
    pdf=source(name,Path(folder))
    if not pdf: raise RuntimeError("Missing edition")
    for item in pool.map(audit, [(name,pdf,n) for n in {"Beethoven9":[8,49,179,218,254,255,261,262,271],"SousaPiano":[2],"Berlioz":[1,23,88,89,90,91,92,115,132,139,144],"Mahler2":[3,19,137,162,198,201,203,204,207],"Bruckner8":[12,18,53,99,121,124,126,129,132,133],"Mahler8":[203,206,212,213,214]}[name]]):
        print("CHECK",json.dumps(item,separators=(',',':')))
