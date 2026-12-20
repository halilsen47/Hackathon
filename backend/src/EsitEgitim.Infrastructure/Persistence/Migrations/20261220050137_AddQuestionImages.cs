using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EsitEgitim.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddQuestionImages : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "HasImage",
                table: "QuestionRequests",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "QuestionImages",
                columns: table => new
                {
                    QuestionRequestId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Data = table.Column<byte[]>(type: "varbinary(max)", nullable: false),
                    ContentType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_QuestionImages", x => x.QuestionRequestId);
                    table.ForeignKey(
                        name: "FK_QuestionImages_QuestionRequests_QuestionRequestId",
                        column: x => x.QuestionRequestId,
                        principalTable: "QuestionRequests",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "QuestionImages");

            migrationBuilder.DropColumn(
                name: "HasImage",
                table: "QuestionRequests");
        }
    }
}
