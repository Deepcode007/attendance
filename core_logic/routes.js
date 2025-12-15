const { app, mongoose, bcrypt, JWT_KEY, jwt, zod, WebSocketServer } = require("./import")
const { usermodel, classmodel, attendancemodel, signupzod, loginzod} = require("./schema")
const { schemaerror, dupemail, invalid, clnotfound } = require("./errors")

let activeSession = {};
let connected = [];
const server = app.listen(3000);

function auth(req,res,next)
{
    let token = req.headers.authorization
    try{
        let data = jwt.verify(token, JWT_KEY)
        req.data=data
        next()
    }
    catch(err)
    {
        res.status(401).json({
            "success": false,
            "error": "Unauthorized, token missing or invalid"
        })
        return;
    }
}


app.post("/auth/signup", async(req,res)=>{
    const obj = req.body
    const result = signupzod.safeParse(obj)
    if(!result.success)
    {
        res.status(400).json(schemaerror());
        return;
    }

    const check = await usermodel.findOne({email: obj.email})
    if(check!=null)
    {
        res.status(400).json(dupemail());
        return;
    }
    obj.password = await bcrypt.hash(obj.password, 10)

    let user = await usermodel.create(obj)
    res.status(201).json({
        success: true,
        data: {
            _id: user._id,
            name: obj.name,
            email: user.email,
            role: user.role
        }
    })

})

app.post("/auth/login", async(req,res)=>{
    const obj = req.body
    const result = loginzod.safeParse(obj)
    if(!result.success)
    {
        res.status(400).json(schemaerror());
        return;
    }

    let user = await usermodel.findOne({email: obj.email})
    if(user==null || !(await bcrypt.compare(obj.password, user.password)))
    {
        res.status(400).json(invalid());
        return;
    }

    // generate token
    let token = jwt.sign({
        "_id": user._id,
        "role": user.role
    }, JWT_KEY, {expiresIn: 60*30}) // 15 min

    res.status(200).json({
        success: true,
        data: {
            token: token
        }
    })

})


app.get("/auth/me", auth, async(req,res)=>{
    let data = req.data

    let user = await usermodel.findOne({_id:data._id})
    if(user==null)
    {
        res.status(404).json({
            "success": false,
            "error": "User not found"
        });
        return;
    }

    res.status(200).json({
        success: true,
        data:{
            _id: data._id,
            name: user.name,
            email: user.email,
            role: user.role
        }
    })
    
})


//teacher only
app.post("/class", auth, async(req,res)=>{

    let data = req.data
    let user = await usermodel.findOne({_id: data._id})
    if(user == null)
    {
        res.status(404).json({
            "success": false,
            "error": "User not found"
        });
        return;
    }
    else if(data.role!="teacher")
    {
        res.status(403).json({
            "success": false,
            "error": "Forbidden, teacher access required"
        })
        return;
    }

    let classnm = req.body.className
    let result = zod.string().safeParse(classnm)
    if(!result.success)
    {
        res.status(400).json(schemaerror());
        return;
    }
    let cl = await classmodel.create({
        className: classnm,
        teacherId: data._id,
        studentIds: []
    })
    res.status(201).json({
        success: true,
        data: {
            _id: cl._id,
            className: classnm,
            teacherId: data._id,
            studentIds: []
        }
    })

})


app.post("/class/:id/add-student", auth, async(req,res)=>{
    let data = req.data

    let user = await usermodel.findOne({_id: data._id})
    let studid = req.body.studentId
    let result = zod.object({
        studentId: zod.string()
    }).safeParse({ studentId: studid })
    if(!result.success || ! mongoose.Types.ObjectId.isValid(studid))
    {
        res.status(400).json(schemaerror());
        return;
    }
    if(user == null)
    {
        res.status(404).json({
            "success": false,
            "error": "User not found"
        });
        return;
    }
    else if(user.role!="teacher")
    {
        res.status(403).json({
            "success": false,
            "error": "Forbidden, teacher access required"
        })
        return;
    }
    let stud = await usermodel.findOne({_id:studid, role:"student"})

    if(stud==null)
    {
        res.status(404).json({
            "success": false,
            "error": "Student not found"
        });
        return;
    }

    let cid = req.params.id
    let cl = await classmodel.findOne({_id: cid})
    if(cl==null)
    {
        res.status(404).json(clnotfound());
        return;
    }
    else if(cl.teacherId.toString() != data._id.toString())
    {
        res.status(403).json({
            "success": false,
            "error": "Forbidden, not class teacher"
        });
        return;
    }
    if(!cl.studentIds.includes(studid))
    {
        cl = await classmodel.findOneAndUpdate(
            {_id: cid},
            {$push: {studentIds: studid} },
            {new: true}
        )
    }
    res.status(200).json({
        success: true,
        data: {
            _id: cl._id,
            className: cl.className,
            teacherId: cl.teacherId,
            studentIds: cl.studentIds 
        }
    })

})

//Teacher who owns class OR Student enrolled in class
app.get("/class/:id", auth, async(req,res)=>{

    let data = req.data
    let user = await usermodel.findOne({_id: data._id})
    if(user == null)
    {
        res.status(404).json({
            "success": false,
            "error": "User not found"
        });
        return;
    }
    let cid = req.params.id
    let cl = await classmodel.findOne({_id: cid}).populate({select: '_id name email', path:"studentIds"})

    if(cl==null)
    {
        res.status(404).json(clnotfound());
        return;
    }

    if(user.role =="teacher" && (cl.teacherId.toString() != user._id.toString() ))
    {
        res.status(403).json({
            "success": false,
            "error": "Forbidden, not class teacher"
        });
        return;
    }
    else if(user.role == "student" )
    {
        let check = false;
        for(let i of cl.studentIds)
        {
            if(i._id.toString() == data._id)
            {
                check = true; break;
            }
        }
        if(!check)
        {
            res.status(403).json({
                "success": false,
                "error": "Student not found"
            });
            return;
        }
    }

    res.status(200).json({
        success: true,
        data: {
            _id: cid,
            className: cl.className,
            teacherId: cl.teacherId,
            students: cl.studentIds
        }
    })
    
})


app.get("/students", auth, async(req,res)=>{

    let data = req.data

    let user = await usermodel.findOne({_id: data._id})
    if(user == null)
    {
        res.status(404).json({
            "success": false,
            "error": "User not found"
        });
        return;
    }

    if(user.role !="teacher")
    {
        res.status(403).json({
            "success": false,
            "error": "Forbidden, teacher access required"
        })
        return;
    }

    let students = await usermodel.find(
        {role: "student"},
        { _id: 1, name: 1, email: 1 }
    )

    res.status(200).json({
        success: true,
        data: students
    })

})

// 8 student only, enrolled only


// app.get("/class/:id/my-attendance", auth, async(req,res)=>{
//     let data = req.data
//     let user = await usermodel.findOne({_id: data._id})
//     if(user == null)
//     {
//         res.status(404).json({
//             "success": false,
//             "error": "User not found"
//         });
//         return;
//     }
//     let cid = req.params.id
//     let cl = await classmodel.findOne({_id: cid})

//     if(user.role =="teacher")
//     {
//         res.status(403).json({
//             "success": false,
//             "error": "Forbidden, teacher access required"
//         })
//         return;
//     }
//     else if(user.role == "student" && !cl.studentIds.includes(data._id))
//     {
//         res.status(404).json({
//             "success": false,
//             "error": "Student not found"
//         });
//         return;
//     }
// })


//9. Teacher only, must own the class

app.post("/attendance/start", auth, async(req,res)=>{

    let data = req.data

    let user = await usermodel.findOne({_id: data._id})
    if(user == null)
    {
        res.status(404).json({
            "success": false,
            "error": "User not found"
        });
        return;
    }
    else if(user.role!="teacher")
    {
        res.status(403).json({
            "success": false,
            "error": "Forbidden, teacher access required"
        })
        return;
    }

    let cid = req.body.classId
    let result = zod.string().safeParse(cid)
    if(!result.success || ! mongoose.Types.ObjectId.isValid(cid))
    {
        res.status(400).json(schemaerror());
        return;
    }

    let cl = await classmodel.findOne({_id: cid})
    if(cl==null)
    {
        res.status(404).json(clnotfound());
        return;
    }
    else if(cl.teacherId.toString() != data._id.toString())
    {
        res.status(403).json({
            "success": false,
            "error": "Forbidden, not class teacher"
        });
        return;
    }

    activeSession = {
        classId: cid,
        startedAt: new Date().toISOString(),
        attendance: {}
    };

    res.status(200).json({
        success: true,
        data: {
            classId: cid,
            startedAt: activeSession.startedAt
        }
    })
    console.log(activeSession)
})


//// web socket!!!


const wss = new WebSocketServer({server})

const url = require("url")

wss.on("connection",(ws,req)=>{
    let token = url.parse(req.url, true).query.token
    if(!token)
    {
        ws.send(JSON.stringify({
        "event": "ERROR",
        "data": {
                "message": "Unauthorized or invalid token"
            }
        }));
        ws.close();
        return;
    }
    else
    {
        try{
            let data = jwt.verify(token, JWT_KEY)
            ws.user = { userId: data._id,
                role: data.role
            }
        }
        catch(err){
            ws.send(JSON.stringify({
            "event": "ERROR",
            "data": {
                    "message": "Unauthorized or invalid token"
                }
            }));
            ws.close();
            return;
        }
    }
    connected.push(ws);
    ws.on("message",(data)=>{
        eventhandler(ws, JSON.parse(data) );
    })
})

async function eventhandler(ws,data)
{
    if(data.event=="ATTENDANCE_MARKED")
    {
        if(ws.user.role!="teacher")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "Forbidden, teacher event only"
                }
            }));
            // ws.close();
            return;
        }
        if(JSON.stringify(activeSession)=="{}")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "No active attendance session"
                }
            }))
            return;
            // ws.close()
        }
        let studentId = data.data.studentId;
        activeSession.attendance[studentId] = data.data.status;
        connected.forEach(x=>{
            x.send(JSON.stringify({
                "event": "ATTENDANCE_MARKED",
                "data": {
                    "studentId": studentId,
                    "status": data.data.status
                }
            }))
        })
    }
    else if(data.event == "TODAY_SUMMARY")
    {
        if(ws.user.role!="teacher")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "Forbidden, teacher event only"
                }
            }));
            // ws.close();
            return;
        }
        if(JSON.stringify(activeSession)=="{}")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "No active attendance session"
                }
            }))
            return;
            // ws.close()
        }
        let present =0, absent = 0;
        Object.keys(activeSession.attendance).forEach(x=>{
            if(activeSession.attendance[x]=="present") present++;
            else absent++;
        })
        let obj = {
            "event": "TODAY_SUMMARY",
            data: {
                present: present,
                absent: absent,
                total: present+absent
            }
        }
        connected.forEach(x=>{
            x.send(JSON.stringify(obj))
        })
    }
    else if(data.event=="MY_ATTENDANCE")
    {
        if(ws.user.role!="student")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "Forbidden, student event only"
                }
            }));
            // ws.close();
            return;
        }
        if(JSON.stringify(activeSession)=="{}")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "No active attendance session"
                }
            }))
            return;
            // ws.close()
        }
        let obj={
            "event": "MY_ATTENDANCE",
            "data": {
                "status": "present"
            }
        }
        if(!activeSession.attendance[ws.user.userId]) obj.data.status="not yet updated"
        else obj.data.status= activeSession.attendance[ws.user.userId];
        ws.send(JSON.stringify(obj));
    }
    else if(data.event=="DONE")
    {
        if(ws.user.role!="teacher")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "Forbidden, teacher event only"
                }
            }));
            // ws.close();
            return;
        }
        if(JSON.stringify(activeSession)=="{}")
        {
            ws.send(JSON.stringify({
                "event": "ERROR",
                "data": {
                    "message": "No active attendance session"
                }
            }))
            return;
            // ws.close()
        }

        let cid = activeSession.classId
        for(let i of Object.keys(activeSession.attendance))
        {
            await attendancemodel.create({
                classId: cid,
                studentId: i,
                status: activeSession.attendance[i]
            })
        }
        let present =0, absent = 0;
        Object.keys(activeSession.attendance).forEach(x=>{
            if(activeSession.attendance[x]=="present") present++;
            else absent++;
        })
        let obj = {
            "event": "DONE",
            data: {
                message: "Attendance persisted",
                present: present,
                absent: absent,
                total: present+absent
            }
        }

        connected.forEach(x=>{
            x.send(JSON.stringify(obj))
        })
        activeSession={}
    }
}