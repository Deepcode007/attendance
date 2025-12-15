function dupemail() //400
{
    let obj = {
        "success": false,
        "error": "Email already exists"
    }
    return obj;
}



function schemaerror() //400
{
    let obj= {
        "success": false,
        "error": "Invalid request schema",
    }
    return obj;
}

function invalid() //400
{
    let obj = {
        "success": false,
        "error": "Invalid email or password"
    }
    return obj;
}

function clnotfound() // 404
{
    let obj = {
        "success": false,
        "error": "Class not found"
    }
    return obj;
}

module.exports = { schemaerror, dupemail, invalid, clnotfound }